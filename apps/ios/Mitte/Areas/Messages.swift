import SwiftUI

private struct Conversation: Identifiable {
    let people: [String]
    var id: String { people.joined(separator: "\u{0}") }
    var name: String { people.formatted(.list(type: .and)) }
    let history: [JSON]
    var unread: Int { history.filter { !$0["gelesen"].bool }.count }

    static func parse(_ messages: [JSON], me: String) -> [Conversation] {
        let groups = Dictionary(grouping: messages) { n in
            // A bot replying as a guest does not belong to the set of people.
            let all = n["an"].list.map(\.text) + (n["bot"].text == "gast" ? [] : [n["von"].text])
            return Set(all).filter { $0 != me }.sorted()
        }
        return groups.map { Conversation(people: $0.key, history: $0.value) }
            .sorted { ($0.history.first?.instant ?? .distantPast) > ($1.history.first?.instant ?? .distantPast) }
    }
}

struct MessagesView: View {
    let id: String
    @EnvironmentObject private var model: MitteModel
    @Environment(\.scenePhase) private var phase
    @State private var composing = false
    @State private var messages: [JSON] = []
    @State private var cursor = ""
    @State private var loaded = false
    @State private var busy = false
    @State private var failure: String?
    @State private var pass = UUID()
    @State private var person: JSON?
    @State private var running = false

    private var chats: [Conversation] { Conversation.parse(messages, me: model.me.name) }
    private var chat: Conversation? { chats.first { $0.history.contains { $0.id == id } } }

    var body: some View {
        Group {
            if !loaded && failure == nil {
                ProgressView("Nachrichten laden …")
            } else if let failure {
                RetryView(failure: failure) { await load() }
            } else if id.isEmpty {
                list
            } else if let chat {
                conversation(chat)
            } else {
                EmptyNotice(text: "Dieses Gespräch ist nicht mehr verfügbar.")
            }
        }
        .task { await load() }
        .onChange(of: model.refresh) {
            // The read state is updated jointly per conversation. It must not
            // cancel its own loading after every message.
            if !running { Task { await load() } }
        }
        .task(id: phase) {
            guard phase == .active else { return }
            while !Task.isCancelled {
                do { try await Task.sleep(for: .seconds(15)) } catch { return }
                if !busy && !composing && !running && model.phase == .ready { await load() }
            }
        }
        .refreshable { await load() }
        .sheetActive(composing)
        .sheet(isPresented: $composing) {
            PostEditor(kind: .message, recipients: chat?.people ?? [])
        }
    }

    private var list: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                PageTitle("Nachrichten") { composing = true }
                    .padding(.bottom, 14)
                if chats.isEmpty { EmptyNotice(text: "Noch keine Nachrichten", symbol: "envelope") }
                ForEach(chats) { group in
                    if let latest = group.history.first {
                        AreaLink(value: Destination(.messages, latest.id), sameEntries: group.history.map(\.id)) {
                            ConversationRow(chat: group, latest: latest)
                        }
                        .buttonStyle(.plain)
                        Divider().padding(.leading, 54)
                    }
                }
                more
            }.pageMargin()
        }
    }

    private var more: some View {
        Group {
            if !cursor.isEmpty {
                Button("Ältere Nachrichten laden") { Task { await load(nextPage: true) } }
                    .frame(maxWidth: .infinity, minHeight: 50)
                    .disabled(busy)
            }
        }
    }

    private func conversation(_ chat: Conversation) -> some View {
        ScrollViewReader { reader in
            ScrollView {
                LazyVStack(spacing: 12) {
                    more
                    ForEach(chat.history.reversed(), id: \.id) { n in
                        MessageBubble(message: n, own: n["von"].text == model.me.name)
                            .id(n.id)
                    }
                }.padding(.horizontal, 18)
            }
            .defaultScrollAnchor(.bottom, for: .initialOffset)
            .onChange(of: chat.history.first?.id) { _, current in
                guard let current, chat.history.first?["von"].text == model.me.name else { return }
                reader.scrollTo(current, anchor: .bottom)
            }
        }
        .navigationTitle(chat.name)
        .safeAreaInset(edge: .bottom) {
            ComposeButton(title: "Nachricht schreiben") { composing = true }
        }
        .task(id: chat.id) {
            guard chat.people.count == 1, model.callsAllowed else { return }
            person = try? await model.selection("members").first { $0.name == chat.people.first && !$0["bot"].bool }
        }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                if let person { CallButton(person: person) }
            }
        }
    }

    @MainActor private func load(nextPage: Bool = false) async {
        let run = UUID()
        pass = run
        busy = true
        defer { if run == pass { busy = false } }
        do {
            var list = nextPage ? messages : []
            var position = nextPage ? cursor : ""
            var knownItems = Set(list.map(\.id))
            var visited = Set<String>()
            let minimum = messages.count
            repeat {
                try Task.checkCancellation()
                let route = position.isEmpty ? "messages" : "messages?cursor=" + position.urlComponent
                let payload = try await model.load(route)
                guard run == pass, !Task.isCancelled else { return }
                list.append(contentsOf: payload.entries.filter { knownItems.insert($0.id).inserted })
                position = payload["cursor"].text
            } while !nextPage && !position.isEmpty && visited.insert(position).inserted &&
                        (list.count < minimum || (!id.isEmpty && !knownItems.contains(id)))
            cursor = position
            messages = list
            failure = nil
            loaded = true
            guard let history = chat?.history, !running else { return }
            let fresh = history.filter { !$0["gelesen"].bool && $0["von"].text != model.me.name }
            guard !fresh.isEmpty else { return }
            running = true
            defer { running = false }
            for n in fresh {
                guard !Task.isCancelled, pass == run, phase == .active else { return }
                let response = try await model.send("messages/\(n.id)/read", ["fassung": n["fassung"]], method: "PUT")
                guard !Task.isCancelled, pass == run else { return }
                if n["an"].list.count > 1 {
                    // For groups, the server sets the read state up to the latest incoming
                    // message.
                    let ids = Set(fresh.map(\.id))
                    for i in messages.indices where ids.contains(messages[i].id) { messages[i]["gelesen"] = true }
                    break
                }
                if let i = messages.firstIndex(where: { $0.id == n.id }) {
                    messages[i]["gelesen"] = true
                    messages[i]["fassung"] = response["fassung"]
                }
            }
            await model.reload()
        } catch { if !Task.isCancelled && run == pass { failure = error.localizedDescription } }
    }
}

private struct ConversationRow: View {
    let chat: Conversation
    let latest: JSON
    @Environment(\.pageMetrics) private var metrics
    @Environment(\.dynamicTypeSize) private var typeSize
    @EnvironmentObject private var model: MitteModel

    var body: some View {
        HStack(spacing: 12) {
            if chat.people.count > 1 {
                ZStack {
                    PersonImage(name: chat.people[0], size: 32).offset(x: -6, y: -7)
                    PersonImage(name: chat.people[1], size: 32)
                        .overlay { Circle().stroke(Color.paper, lineWidth: 2) }.offset(x: 6, y: 7)
                }.frame(width: 44, height: 46)
            } else {
                PersonImage(name: chat.people.first ?? "", size: 44)
            }
            VStack(alignment: .leading, spacing: 5) {
                let row = metrics.narrow || typeSize >= .xLarge
                    ? AnyLayout(VStackLayout(alignment: .leading, spacing: 3))
                    : AnyLayout(HStackLayout(spacing: 8))
                row {
                    Text(chat.name).font(.body.weight(.semibold)).lineLimit(typeSize.isAccessibilitySize ? nil : 2)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Text(latest.instant, style: .relative).font(.caption).foregroundStyle(.secondary)
                }
                HStack {
                    let prefix = latest["von"].text == model.me.name ? "Du · " : ""
                    Text(prefix + latest.content).lineLimit(typeSize.isAccessibilitySize ? 3 : 1).font(.subheadline)
                        .foregroundStyle(chat.unread > 0 ? Color.primary : Color.secondary)
                    Spacer()
                    if chat.unread > 0 {
                        Text("\(chat.unread)").font(.caption.bold()).foregroundStyle(.white)
                            .padding(5).frame(minWidth: 22).background(Color.accentColor, in: Capsule())
                            .accessibilityLabel("\(chat.unread) ungelesen")
                    }
                }
            }
        }
        .padding(.vertical, 12).contentShape(Rectangle())
    }
}

private struct MessageBubble: View {
    let message: JSON
    let own: Bool
    @Environment(\.pageMetrics) private var metrics
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let narrow = metrics.narrow || typeSize.isAccessibilitySize || !message["umfrage"].dictionary.isEmpty
        HStack(alignment: .bottom, spacing: narrow ? 0 : 9) {
            if own { Spacer(minLength: narrow ? 0 : 35) }
            else if !narrow { PersonImage(name: message["von"].text, size: 32) }
            VStack(alignment: .leading, spacing: 6) {
                if !own {
                    HStack(spacing: 6) {
                        Text(message["von"].text).font(.caption.weight(.semibold))
                        if !message["bot"].text.isEmpty { BotBadge() }
                    }
                }
                PostText(text: message.content)
                if !message["umfrage"].dictionary.isEmpty {
                    PollView(id: message.id, template: message["umfrage"], area: "nachrichten")
                        .foregroundStyle(Color.primary)
                        .background(Color.paper, in: RoundedRectangle(cornerRadius: 18))
                }
                Text(message.instant.formatted(date: .abbreviated, time: .shortened)).font(.caption2).opacity(0.73)
            }
            .padding(.horizontal, 15).padding(.vertical, 12)
            .foregroundStyle(own ? Color.paper : Color.primary)
            .background(own ? Color.primary : Color.primary.opacity(0.065), in: RoundedRectangle(cornerRadius: 20))
            if !own { Spacer(minLength: narrow ? 0 : 24) }
        }
    }
}

struct BotReadsAlong: View {
    let names: [String]
    // Single steps instead of one long chain that the compiler cannot check in time.
    private var notice: String {
        let list: String = names.formatted(.list(type: .and))
        let verb: String = names.count == 1 ? "liest" : "lesen"
        let first: String = names.first ?? ""
        return "\(list) \(verb) mit. Neue Beiträge gehen an einen externen KI-Dienst. „@\(first) stopp“ beendet das."
    }

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            BotBadge()
            Text(notice)
                .font(.footnote).foregroundStyle(.secondary)
        }
        .accessibilityElement(children: .combine)
    }
}

struct BotBadge: View {
    var body: some View {
        Text("Bot").font(.caption2.weight(.semibold))
            .padding(.horizontal, 6).padding(.vertical, 1)
            .background(Color.accentColor.opacity(0.15), in: RoundedRectangle(cornerRadius: 5))
            .accessibilityLabel("Automatisches Konto")
    }
}
