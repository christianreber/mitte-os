import SwiftUI
import PhotosUI
import UniformTypeIdentifiers

struct ComposeButton: View {
    let title: String
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            HStack(spacing: 12) {
                Image(systemName: "plus.circle.fill").font(.title2)
                Text(title + " …")
                Spacer()
                Image(systemName: "square.and.pencil")
            }
            .foregroundStyle(.secondary)
            .padding(.horizontal, 17)
            .frame(minHeight: 50)
            .background(.regularMaterial, in: Capsule())
            .overlay { Capsule().stroke(Color.hairline) }
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("compose-post")
        .padding(.horizontal, 16)
        .padding(.bottom, 5)
    }
}

enum PostKind: String {
    case question = "Neue Frage"
    case poll = "Neue Umfrage"
    case comment = "Kommentar"
    case response = "Antwort"
    case message = "Nachricht"
}

struct PostEditor: View {
    var kind: PostKind
    var entry: JSON = .null
    var number: Int?
    var recipients: [String] = []
    @EnvironmentObject private var model: MitteModel
    @Environment(\.dismiss) private var close
    @StateObject private var job = WriteJob()
    @State private var title = ""
    @State private var text = ""
    @State private var attachments = [Attachment]()
    @State private var openingFile = false
    @State private var photo: PhotosPickerItem?
    @State private var selection = [String]()
    @State private var discardingAttachments = false
    @State private var choosingPerson = false
    @State private var poll = PollDraft()
    @State private var preview = false
    @State private var newerEntry: JSON?
    @State private var succeeded = false
    @State private var fileLoading = false
    @Environment(\.verticalSizeClass) private var height
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var project = ""
    @State private var projects: [JSON] = []
    @State private var projectFailure: String?
    @State private var bots = [String]()

    private var fresh: Bool { kind == .question || kind == .poll }
    private var requestKey: String {
        [kind.rawValue, entry.id, String(number ?? 0), recipients.sorted().joined(separator: "\u{0}")].joined(separator: "/")
    }
    private var hasPoll: Bool { kind == .poll || poll.active }
    private var valid: Bool {
        guard !job.active && !fileLoading && text.count <= 99_000 else { return false }
        if text.trimmed.isEmpty && !(fresh && hasPoll) { return false }
        if fresh && (title.trimmed.isEmpty || title.count > 160) { return false }
        if kind == .message && (selection.isEmpty || onlyBot) { return false }
        return !hasPoll || poll.valid(withTitle: !fresh)
    }

    var body: some View {
        NavigationStack {
            Form {
                receiver
                if commissioned || onlyBot || !entry["bots"].list.isEmpty { botNotice }
                Section {
                    if fresh { TextField("Titel", text: $title, axis: .vertical).font(.headline) }
                    if preview {
                        PostText(text: text)
                    } else {
                        TextField("Text schreiben …", text: $text, axis: .vertical)
                            .lineLimit((height == .compact ? 2 : 5)...16)
                            .accessibilityIdentifier("post-text")
                    }
                    tools
                    ForEach(attachments) { attachment in
                        HStack {
                            Label(attachment.name, systemImage: attachment.kind == "bild" ? "photo" : "doc")
                            Spacer()
                            Button("Entfernen", systemImage: "xmark.circle") {
                                attachments.removeAll { $0.id == attachment.id }
                            }.labelStyle(.iconOnly)
                        }
                    }
                    if fileLoading { ProgressView("Datei wird gelesen") }
                } footer: {
                    Text("Markdown wird unterstützt. Pro Anhang bis 10 MB, für Markdown bis 1 MB, zusammen bis 25 MB.")
                }
                if fresh { projectReference }
                PollFields(draft: $poll, withTitle: !fresh, always: kind == .poll)
                if let newerEntry {
                    Section("Zwischenzeitlich geändert") {
                        Text(newerEntry.title).font(.headline)
                        Text(newerEntry.content).lineLimit(5)
                        Text("Dein Text bleibt erhalten. Prüfe den neuen Stand, bevor du erneut sendest.")
                    }
                }
            }
            .disabled(job.active)
            .navigationTitle(kind.rawValue)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Schließen") {
                        if attachments.isEmpty { close() }
                        else { discardingAttachments = true }
                    }.disabled(job.active)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Senden") { Task { await send() } }
                        .disabled(!valid)
                        .accessibilityIdentifier("send-post")
                }
            }
            .task {
                attachments = model.attachments[requestKey] ?? []
                text = model.drafts[requestKey] ?? ""
                title = model.drafts[requestKey + "/title"] ?? ""
                if fresh {
                    project = model.drafts[requestKey + "/project"] ?? ""
                }
                if recipients.isEmpty, let groups = model.drafts[requestKey + "/recipients"] {
                    selection = groups.split(separator: "\u{0}").map(String.init)
                } else { selection = recipients }
                if let previous = PollDraft.parse(model.drafts[requestKey + "/poll"]) { poll = previous }
            }
            .confirmationDialog("Anhänge entfernen?", isPresented: $discardingAttachments, titleVisibility: .visible) {
                Button("Mit Anhängen behalten") { close() }
                Button("Ohne Anhänge schließen", role: .destructive) {
                    model.attachments[requestKey] = nil
                    close()
                }
            } message: { Text("Dein Text bleibt in dieser Sitzung als Entwurf erhalten.") }
            .onChange(of: attachments.map(\.id)) {
                if !succeeded && model.phase == .ready { model.attachments[requestKey] = attachments }
            }
            .task { if fresh { await loadProjects() } }
            .task {
                if kind != .comment {
                    bots = ((try? await model.selection("members")) ?? []).filter { $0["bot"].bool }.map(\.name)
                }
            }
            .onChange(of: selection) { _, value in
                if recipients.isEmpty && !succeeded { model.drafts[requestKey + "/recipients"] = value.joined(separator: "\u{0}") }
            }
            .onChange(of: project) { _, value in
                if !succeeded { model.drafts[requestKey + "/project"] = value }
            }
            .onChange(of: poll) { _, value in
                if !succeeded { model.drafts[requestKey + "/poll"] = value.secured }
            }
            .onChange(of: text) { _, value in if !succeeded { model.drafts[requestKey] = value } }
            .onChange(of: title) { _, value in if !succeeded { model.drafts[requestKey + "/title"] = value } }
            .interactiveDismissDisabled(job.active || !attachments.isEmpty)
            .sheet(isPresented: $choosingPerson) {
                PersonPicker(selection: $selection, addressing: kind == .message, withBots: kind != .comment) { name in text += "@" + name + " " }
            }
            .fileImporter(isPresented: $openingFile, allowedContentTypes: [.image, .pdf, .movie, .plainText, .data]) { result in
                do { let url = try result.get(); attach(try Attachment.read(url)) }
                catch { job.failure = "Wähle ein Bild, ein PDF, ein Video oder eine Markdown-Datei innerhalb der Grenzen." }
            }
            .task(id: photo) { await loadPhoto() }
            .reportsFailure(job)
        }
    }

    // Before sending it is clear that an external service receives the history.
    private var commissioned: Bool {
        let content = title + "\n" + text
        return bots.contains { name in content.localizedCaseInsensitiveContains("@" + name) }
    }
    // Bots accept no direct messages.
    private var onlyBot: Bool { kind == .message && selection.count == 1 && bots.contains(selection[0]) }
    private var transfer: String {
        if onlyBot { return "Bots arbeiten nur in Gruppengesprächen und Diskussionen. Füge mindestens eine weitere Person hinzu." }
        if kind != .message {
            return "Beim Senden gehen die ganze Diskussion mit allen Namen und alle neuen Beiträge an einen externen KI-Dienst. Die Antworten sehen alle Mitglieder."
        }
        if selection.count < 2 { return "Bots arbeiten nur in Gruppengesprächen und Diskussionen. Es geht nichts an einen KI-Dienst." }
        return "Beim Senden gehen der gesamte bisherige Verlauf dieses Gesprächs mit allen Namen und alle neuen Nachrichten an einen externen KI-Dienst."
    }

    private var botNotice: some View {
        Section {
            if commissioned || onlyBot {
                Text(transfer)
                    .font(.footnote).foregroundStyle(.orange)
            } else {
                BotReadsAlong(names: entry["bots"].list.map(\.text))
            }
        }
    }

    @ViewBuilder private var projectReference: some View {
        Group {
            if let projectFailure {
                RetryView(failure: projectFailure) { await loadProjects() }
            } else if !projects.isEmpty {
                Picker("Projekt", selection: $project) {
                    Text("Ohne Projekt").tag("")
                    ForEach(projects, id: \.id) { p in Text(p.title).tag(p.id) }
                }
            }
        }
    }

    private func loadProjects() async {
        projectFailure = nil
        do {
            projects = try await model.selection("projects")
            if !projects.contains(where: { $0.id == project }) { project = "" }
        } catch { if !Task.isCancelled { projectFailure = error.localizedDescription } }
    }

    @ViewBuilder private var receiver: some View {
        if kind == .message {
            Section {
                if recipients.isEmpty {
                    Button { choosingPerson = true } label: {
                        Label(selection.isEmpty ? "Empfänger wählen" : selection.joined(separator: ", "), systemImage: "person.crop.circle.badge.plus")
                    }
                } else { Text("An " + recipients.joined(separator: ", ")) }
            } footer: {
                Text("Nur die Beteiligten sehen die Nachricht. Sie können eine E-Mail mit Textvorschau erhalten. Bitte keine vertraulichen Inhalte senden.")
            }
        } else {
            Section {
                if !entry.title.isEmpty { Text(entry.title).font(.headline) }
                if let number, number > 0, number <= entry["beitraege"].list.count {
                    let source = entry["beitraege"].list[number - 1]
                    Text(source["person"].text + "\n" + source.content).lineLimit(4).foregroundStyle(.secondary)
                }
                Text("Alle Mitglieder sehen deinen Beitrag. Erwähnte und abonnierende Personen können benachrichtigt werden.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
        }
    }

    private var tools: some View {
        let width: CGFloat = typeSize.isAccessibilitySize ? 68 : 44
        return LazyVGrid(columns: [GridItem(.adaptive(minimum: width, maximum: 84), spacing: 4)], spacing: 10) {
            Button { openingFile = true } label: {
                Label("Datei", systemImage: "paperclip").frame(minWidth: 44, minHeight: 44)
            }
            PhotosPicker(selection: $photo, matching: .images) {
                Label("Foto", systemImage: "photo").frame(minWidth: 44, minHeight: 44)
            }
            if kind != .message {
                Button { choosingPerson = true } label: {
                    Label("Erwähnen", systemImage: "at").frame(minWidth: 44, minHeight: 44)
                }
            }
            Menu {
                Button("Fett") { text += "**Text**" }
                Button("Kursiv") { text += "*Text*" }
                Button("Link") { text += "[Titel](https://)" }
                Button("Liste") { text += "\n- " }
            } label: { Label("Formatierung", systemImage: "textformat").frame(minWidth: 44, minHeight: 44) }
            Button { preview.toggle() } label: {
                Label(preview ? "Bearbeiten" : "Vorschau", systemImage: preview ? "pencil" : "eye")
                    .frame(minWidth: 44, minHeight: 44)
            }
        }
        .buttonStyle(.borderless)
        .labelStyle(.iconOnly)
        .frame(maxWidth: 440, minHeight: 44, alignment: .leading)
    }

    private func attach(_ file: Attachment) {
        let totalSize = attachments.reduce(file.payload?.count ?? 0) { $0 + ($1.payload?.count ?? 0) }
        guard totalSize <= 25 * 1024 * 1024, attachments.count < 20 else {
            job.failure = "Höchstens 20 Anhänge mit insgesamt 25 MB sind möglich."
            return
        }
        attachments.append(file)
    }

    private func loadPhoto() async {
        guard let photo else { return }
        fileLoading = true
        defer { fileLoading = false }
        do {
            guard let payload = try await photo.loadTransferable(type: Data.self),
                  let image = UIImage(data: payload), let jpeg = image.jpegData(compressionQuality: 0.85),
                  jpeg.count <= 10 * 1024 * 1024 else { throw ServiceError(status: 413) }
            try Task.checkCancellation()
            attach(.make(payload: jpeg, name: "Foto.jpg", kind: "bild", format: "image/jpeg"))
        } catch { if !Task.isCancelled { job.failure = "Das Foto konnte nicht geladen werden oder ist größer als 10 MB." } }
    }

    private func send() async {
        let basisEntry = newerEntry ?? entry
        let path: String
        var package: JSON = ["inhalt": .string(([text.trimmed] + attachments.map(\.reference)).joined(separator: "\n\n"))]
        if !attachments.isEmpty { package["bilder"] = .array(attachments.map(\.image)) }
        if hasPoll { package["umfrage"] = poll.payload(withTitle: !fresh) }
        switch kind {
        case .question, .poll:
            path = "discussions"
            package["titel"] = .string(title.trimmed)
            if !project.isEmpty { package["projekt"] = .string(project) }
        case .response:
            path = "discussions/\(entry.id)/replies"
            package["fassung"] = basisEntry["fassung"]
            if let number { package["antwortAuf"] = .int(number) }
        case .comment:
            path = "tasks/\(entry.id)/comments"
            package["fassung"] = basisEntry["fassung"]
        case .message:
            path = "messages"
            package["an"] = .array(selection.map(JSON.string))
        }
        if let payload = await job.send(model, path, package) {
            succeeded = true
            model.attachments[requestKey] = nil
            model.drafts[requestKey] = nil
            model.drafts[requestKey + "/title"] = nil
            model.drafts[requestKey + "/project"] = nil
            model.drafts[requestKey + "/recipients"] = nil
            model.drafts[requestKey + "/poll"] = nil
            close()
            if fresh { model.show(Destination(.discussions, payload.id)) }
            if kind == .message && recipients.isEmpty { model.show(Destination(.messages, payload.id)) }
        } else if job.conflict && (kind == .response || kind == .comment) {
            let base = kind == .response ? "discussions/" : "tasks/"
            newerEntry = try? await model.load(base + entry.id)
        }
    }
}

struct PersonPicker: View {
    @Binding var selection: [String]
    var addressing = true
    var withBots = false
    var mention: ((String) -> Void)? = nil
    @EnvironmentObject private var model: MitteModel
    @Environment(\.dismiss) private var close
    @State private var people: [JSON] = []
    @State private var search = ""
    @State private var loaded = false
    @State private var failure: String?

    var body: some View {
        NavigationStack {
            if let failure {
                RetryView(failure: failure) { await load() }
            } else {
                List {
                    if !loaded { ProgressView() }
                    ForEach(people.filter { search.isEmpty || $0.name.localizedStandardContains(search) }, id: \.id) { person in
                        Button {
                            if !addressing {
                                mention?(person.name)
                                close()
                            } else if selection.contains(person.name) {
                                selection.removeAll { $0 == person.name }
                            } else { selection.append(person.name) }
                        } label: {
                            HStack {
                                PersonImage(name: person.name, photo: person["foto"].text)
                                VStack(alignment: .leading, spacing: 2) {
                                    HStack(spacing: 6) {
                                        Text(person.name)
                                        if person["bot"].bool { BotBadge() }
                                    }
                                    if person["bot"].bool {
                                        Text("Gibt den gesamten Verlauf an einen externen KI-Dienst weiter.")
                                            .font(.caption).foregroundStyle(.secondary)
                                    }
                                }
                                Spacer()
                                if selection.contains(person.name) { Image(systemName: "checkmark") }
                            }
                        }
                    }
                }
                .searchable(text: $search, prompt: "Name")
                .navigationTitle(addressing ? "Mitglieder" : "Erwähnen")
                .toolbar { Button("Fertig") { close() } }
            }
        }
        .task { await load() }
    }

    private func load() async {
        do {
            failure = nil
            people = try await model.selection("members").filter { $0.name != model.me.name && (withBots || !$0["bot"].bool) }
            loaded = true
        } catch { if !Task.isCancelled { failure = error.localizedDescription } }
    }
}
// A question already has a title. For attachments, a separate question
// text names the ballot independently of the task or conversation.
struct PollDraft: Equatable, Codable {
    var active = false
    var title = ""
    var options = ["", ""]
    var multiple = false
    var covered = true
    var hasDeadline = false
    var deadline = Date.now.addingTimeInterval(86400 * 7)

    func valid(withTitle: Bool) -> Bool {
        if withTitle && !(1...160).contains(title.trimmed.count) { return false }
        let normalized = options.map { $0.split(whereSeparator: \.isWhitespace).joined(separator: " ").lowercased() }
        guard (2...10).contains(options.count), Set(normalized).count == options.count,
              options.allSatisfy({ (1...100).contains($0.trimmed.count) }) else { return false }
        return !hasDeadline || deadline > Date()
    }

    func payload(withTitle: Bool) -> JSON {
        var value: JSON = [
            "optionen": .array(options.map { .string($0.trimmed) }), "mehrfach": .bool(multiple),
            "ohneNamen": .bool(covered), "frist": hasDeadline ? .int(Int(deadline.timeIntervalSince1970 * 1000)) : .null
        ]
        if withTitle { value["titel"] = .string(title.trimmed) }
        return value
    }

    var secured: String? {
        guard let payload = try? JSONEncoder().encode(self) else { return nil }
        return String(decoding: payload, as: UTF8.self)
    }

    static func parse(_ draft: String?) -> Self? {
        guard let draft else { return nil }
        return try? JSONDecoder().decode(Self.self, from: Data(draft.utf8))
    }
}

struct PollFields: View {
    @Binding var draft: PollDraft
    let withTitle: Bool
    var always = false
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        if !always {
            Toggle("Umfrage hinzufügen", isOn: $draft.active)
                .accessibilityIdentifier("add-poll")
        }
        if always || draft.active {
            Section("Abstimmung") {
                if withTitle {
                    TextField("Frage der Umfrage", text: $draft.title, axis: .vertical)
                        .accessibilityIdentifier("poll-title")
                }
                ForEach(draft.options.indices, id: \.self) { i in
                    TextField("Option \(i + 1)", text: Binding(
                        get: { draft.options.indices.contains(i) ? draft.options[i] : "" },
                        set: { if draft.options.indices.contains(i) { draft.options[i] = $0 } }
                    ))
                }
                let row = typeSize >= .xxLarge
                    ? AnyLayout(VStackLayout(alignment: .leading, spacing: 12))
                    : AnyLayout(HStackLayout(spacing: 12))
                row {
                    Button("Hinzufügen") { draft.options.append("") }.disabled(draft.options.count >= 10)
                    if typeSize < .xxLarge { Spacer() }
                    Button("Letzte entfernen") { draft.options.removeLast() }.disabled(draft.options.count <= 2)
                }.buttonStyle(.borderless)
                Toggle("Mehrfachauswahl", isOn: $draft.multiple)
                Toggle("Namen im Ergebnis ausblenden", isOn: $draft.covered)
                Toggle("Frist setzen", isOn: $draft.hasDeadline)
                if draft.hasDeadline {
                    DatePicker("Abstimmen bis", selection: $draft.deadline, in: Date.now...)
                }
            }
        }
    }
}
