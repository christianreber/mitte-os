#import <AppKit/AppKit.h>
#import <AuthenticationServices/AuthenticationServices.h>
#include <node_api.h>

// Electron 45.8.2 does not pass the required user verification to macOS.
// This workaround goes away with electron/electron#56117.
static NSArray *Requests(NSData *task) {
    NSString *domain = @"mitte.de";
    ASAuthorizationPlatformPublicKeyCredentialProvider *system =
        [[ASAuthorizationPlatformPublicKeyCredentialProvider alloc] initWithRelyingPartyIdentifier:domain];
    ASAuthorizationSecurityKeyPublicKeyCredentialProvider *usb =
        [[ASAuthorizationSecurityKeyPublicKeyCredentialProvider alloc] initWithRelyingPartyIdentifier:domain];
    NSArray *requests = @[[system createCredentialAssertionRequestWithChallenge:task],
                          [usb createCredentialAssertionRequestWithChallenge:task]];
    for (id<ASAuthorizationPublicKeyCredentialAssertionRequest> request in requests) {
        request.userVerificationPreference = ASAuthorizationPublicKeyCredentialUserVerificationPreferenceRequired;
    }
    return requests;
}

@interface MittePasskey : NSObject <ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding>
@property(nonatomic, strong) ASAuthorizationController *dialog;
@property(nonatomic, strong) NSWindow *hostWindow;
@property(nonatomic) napi_threadsafe_function reply;
@end

static MittePasskey *active;

@implementation MittePasskey
- (ASPresentationAnchor)presentationAnchorForAuthorizationController:(ASAuthorizationController *)controller {
    return self.hostWindow;
}

- (void)finish:(NSDictionary *)data {
    if (active != self) return;
    napi_threadsafe_function reply = self.reply;
    active = nil;
    void *value = (__bridge_retained void *)data;
    if (napi_call_threadsafe_function(reply, value, napi_tsfn_nonblocking) != napi_ok) {
        CFBridgingRelease(value);
    }
    napi_release_threadsafe_function(reply, napi_tsfn_release);
}

- (void)authorizationController:(ASAuthorizationController *)controller
   didCompleteWithAuthorization:(ASAuthorization *)result {
    id<ASAuthorizationPublicKeyCredentialAssertion> proof = (id)result.credential;
    if (![proof conformsToProtocol:@protocol(ASAuthorizationPublicKeyCredentialAssertion)] ||
        !proof.userID.length || !proof.credentialID.length || !proof.rawAuthenticatorData.length ||
        !proof.rawClientDataJSON.length || !proof.signature.length) {
        [self finish:@{}];
        return;
    }
    [self finish:@{@"id": proof.credentialID, @"userHandle": proof.userID,
                        @"clientDataJSON": proof.rawClientDataJSON,
                        @"authenticatorData": proof.rawAuthenticatorData, @"signature": proof.signature}];
}

- (void)authorizationController:(ASAuthorizationController *)controller didCompleteWithError:(NSError *)failure {
    BOOL aborted = [failure.domain isEqualToString:ASAuthorizationErrorDomain] &&
                       failure.code == ASAuthorizationErrorCanceled;
    [self finish:aborted ? nil : @{}];
}
@end

// Only hand the response to the calling window on Node's event loop.
static void Settle(napi_env env, napi_value callback, void *context, void *value) {
    NSDictionary *data = CFBridgingRelease(value);
    if (!env || !callback) return;
    napi_value result, receiver;
    napi_get_undefined(env, &receiver);
    napi_get_null(env, &result);
    if (data) {
        napi_create_object(env, &result);
        for (NSString *name in data) {
            NSData *content = data[name];
            napi_value field;
            napi_create_buffer_copy(env, content.length, content.bytes, NULL, &field);
            napi_set_named_property(env, result, name.UTF8String, field);
        }
    }
    napi_call_function(env, receiver, callback, 1, &result, NULL);
}

static napi_value Start(napi_env env, napi_callback_info info) {
    napi_value args[2], name;
    size_t count = 2, len;
    void *bytes;
    napi_get_cb_info(env, info, &count, args, NULL, NULL);
    NSWindow *hostWindow = NSApp.keyWindow;
    if (![NSThread isMainThread] || active || !hostWindow || count != 2 ||
        napi_get_buffer_info(env, args[0], &bytes, &len) != napi_ok || len != 32) {
        napi_throw_error(env, NULL, "Passkey-Auswahl nicht verfügbar");
        return NULL;
    }
    napi_create_string_utf8(env, "Mitte-Passkey", NAPI_AUTO_LENGTH, &name);
    napi_threadsafe_function reply;
    if (napi_create_threadsafe_function(env, args[1], NULL, name, 1, 1, NULL, NULL, NULL,
                                        Settle, &reply) != napi_ok) {
        napi_throw_error(env, NULL, "Passkey-Auswahl konnte nicht gestartet werden");
        return NULL;
    }
    active = [MittePasskey new];
    active.reply = reply;
    active.hostWindow = hostWindow;
    active.dialog = [[ASAuthorizationController alloc] initWithAuthorizationRequests:
        Requests([NSData dataWithBytes:bytes length:len])];
    active.dialog.delegate = active;
    active.dialog.presentationContextProvider = active;
    [active.dialog performRequests];
    return NULL;
}

static napi_value Cancel(napi_env env, napi_callback_info info) {
    MittePasskey *operation = active;
    [operation.dialog cancel];
    [operation finish:nil];
    return NULL;
}

NAPI_MODULE_INIT() {
    napi_property_descriptor methods[] = {
        { "start", NULL, Start, NULL, NULL, NULL, napi_default, NULL },
        { "abbrechen", NULL, Cancel, NULL, NULL, NULL, napi_default, NULL }
    };
    napi_define_properties(env, exports, 2, methods);
    return exports;
}
