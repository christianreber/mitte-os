// Check the real macOS requests before opening the system dialog.
#import "../../macos/Passkey.m"
int main(void) {
    @autoreleasepool {
        NSData *challenge = [NSMutableData dataWithLength:32];
        NSArray *requests = Requests(challenge);
        if (requests.count != 2) return 1;
        for (id<ASAuthorizationPublicKeyCredentialAssertionRequest> request in requests) {
            if (![request.userVerificationPreference isEqualToString:ASAuthorizationPublicKeyCredentialUserVerificationPreferenceRequired] ||
                ![request.challenge isEqualToData:challenge]) return 2;
        }
    }
    return 0;
}
