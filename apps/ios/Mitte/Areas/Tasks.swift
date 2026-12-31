import SwiftUI

enum TaskState: String, CaseIterable {
    case open = "offen"
    case work = "arbeit"
    case done = "fertig"
    case rejected = "abgelehnt"

    var label: String {
        switch self {
        case .open: "Offen"
        case .work: "In Arbeit"
        case .done: "Erledigt"
        case .rejected: "Abgelehnt"
        }
    }

    var symbol: some View {
        let image = switch self {
        case .open: "circle"
        case .work: "circle.righthalf.filled"
        case .done: "checkmark.circle.fill"
        case .rejected: "xmark.circle"
        }
        let tone: Color = switch self {
        case .open: .orange
        case .work, .done: .green
        case .rejected: .secondary
        }
        return Image(systemName: image).foregroundStyle(tone).accessibilityLabel(label)
    }
}

private extension JSON {
    var condition: TaskState { TaskState(rawValue: self["status"].text) ?? .open }
    var taskNumber: String { "MIT-" + String(format: "%02d", self["nummer"].integer) }
    var priority: String {
        switch self["prioritaet"].text {
        case "hoch": "Hoch"
        case "niedrig": "Niedrig"
        default: "Normal"
        }
    }
}

struct TaskRow: View {
    let task: JSON
    var project = ""
    var compactRow = false
    @ScaledMetric(relativeTo: .caption) private var numberWidth: CGFloat = 66
    @Environment(\.dynamicTypeSize) private var size
    @Environment(\.pageMetrics) private var metrics

    var body: some View {
        let narrow = size.isAccessibilitySize || (metrics.narrow && size >= .xLarge)
        AreaLink(value: Destination(.tasks, task.id)) {
            HStack(spacing: 12) {
                task.condition.symbol.frame(width: 19)
                if compactRow && !narrow {
                    Text(task.taskNumber).font(.caption.monospacedDigit())
                        .lineLimit(1).minimumScaleFactor(0.75)
                        .foregroundStyle(.secondary)
                        .frame(width: numberWidth, alignment: .leading)
                }
                VStack(alignment: .leading, spacing: 4) {
                    Text(task.title).font(.body.weight(.medium))
                    if !compactRow || narrow {
                        let text = [task.taskNumber, project].filter { !$0.isEmpty }.joined(separator: " · ")
                        Text(text).font(.footnote).foregroundStyle(.secondary)
                    }
                    if !compactRow && (metrics.narrow || narrow) {
                        let person = task["person"].text
                        let facts = [person, task.priority].filter { !$0.isEmpty }.joined(separator: " · ")
                        Text(facts).font(.caption).foregroundStyle(.secondary)
                    }
                    if !task["hilfe"]["faehigkeiten"].text.isEmpty && !compactRow {
                        Text(task["hilfe"]["faehigkeiten"].text).font(.caption).foregroundStyle(.secondary)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if !compactRow && !narrow && !metrics.narrow {
                    Image(systemName: "chart.bar.fill")
                        .foregroundStyle(task["prioritaet"].text == "hoch" ? Color.accentColor : Color.secondary)
                        .font(.caption2).accessibilityLabel("Priorität " + task.priority)
                    PersonImage(name: task["person"].text, size: 28)
                        .accessibilityHidden(false)
                        .accessibilityLabel(task["person"].text.isEmpty ? "Nicht zugewiesen" : task["person"].text)
                }
            }
            .padding(.vertical, compactRow ? 11 : 14)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier((compactRow ? "compact-task-" : "task-") + task.taskNumber)
        Divider()
    }
}

struct TaskList: View {
    let area: Area
    @Environment(\.pageMetrics) private var metrics
    @Environment(\.dynamicTypeSize) private var typeSize
    @EnvironmentObject private var model: MitteModel
    @State private var mine = false
    @State private var fresh = false
    @State private var projects: [JSON] = []
    @State private var project = ""

    init(area: Area, mine: Bool = false, project: String = "") {
        self.area = area
        _mine = State(initialValue: mine)
        _project = State(initialValue: project)
    }

    var body: some View {
        Group {
            if area == .roadmap {
                Roadmap(project: project)
            } else {
                ServiceView(path, pages: true) { list in
                    ScrollView {
                        LazyVStack(alignment: .leading, spacing: 0) {
                            if area == .helpOut {
                                PageTitle(area.title)
                                NoticeBox(text: "Such dir eine Aufgabe aus und schreib im Kommentar, was du übernehmen möchtest.")
                                    .padding(.vertical, 16)
                            } else {
                                PageTitle(area.title) { fresh = true }
                                filter.padding(.vertical, 16)
                            }
                            if list.entries.isEmpty { EmptyNotice(text: "Keine passenden Aufgaben") }
                            ForEach(list.entries, id: \.id) { task in
                                TaskRow(task: task, project: projectName(task))
                            }
                        }
                        .pageMargin()
                    }
                }
            }
        }
        .task {
            guard area != .roadmap else { return }
            do { projects = try await model.selection("projects") }
            catch { if !Task.isCancelled { model.report(error) } }
        }
        .sheetActive(fresh)
        .sheet(isPresented: $fresh) { TaskForm(project: project) }
    }

    private var path: String { area == .helpOut ? "tasks?hilfe=1" : (mine ? "tasks?mine=1" : "tasks") }

    private func projectName(_ task: JSON) -> String {
        guard let p = projects.first(where: { $0.id == task["projekt"].text }) else { return "" }
        let release = p["releases"].list.first { $0.id == task["release"].text }
        return [p.title, release?["version"].text ?? ""].filter { !$0.isEmpty }.joined(separator: " · ")
    }

    private var taskChoice: some View {
        Picker("Filter", selection: $mine) {
            Text("Alle Aufgaben").tag(false)
            Text("Meine").tag(true)
        }
    }

    private var filter: some View {
        HStack {
            if metrics.width < 330 || typeSize >= .xxLarge {
                taskChoice.pickerStyle(.menu)
                Spacer(minLength: 4)
            } else {
                taskChoice.pickerStyle(.segmented)
            }
            Menu {
                Button("Roadmap", systemImage: "map") { model.show(Destination(.roadmap)) }
                Button("Mithelfen", systemImage: "hand.raised") { model.show(Destination(.helpOut)) }
            } label: {
                Image(systemName: "ellipsis.circle").font(.title2).frame(width: 44, height: 44)
            }.accessibilityLabel("Weitere Ansichten")
        }
    }
}

private struct Roadmap: View {
    @EnvironmentObject private var model: MitteModel
    @State private var projects: [JSON] = []
    @State private var tasks: [JSON] = []
    @State private var project = ""
    @State private var newRelease: String?
    @State private var failure: String?
    @State private var loaded = false

    init(project: String) {
        _project = State(initialValue: project)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                PageTitle("Roadmap")
                if let failure {
                    RetryView(failure: failure) { await load() }
                } else if !loaded {
                    ProgressView()
                } else if projects.isEmpty {
                    EmptyNotice(text: "Noch keine Projekte")
                } else {
                    Picker("Projekt", selection: $project) {
                        ForEach(projects, id: \.id) { p in Text(p.title).tag(p.id) }
                    }.pickerStyle(.menu)
                    if let p = projects.first(where: { $0.id == project }) {
                        ForEach(p["releases"].list, id: \.id) { release in group(release) }
                        group(.null)
                    }
                }
            }.pageMargin()
        }
        .task(id: model.refresh) { await load() }
        .refreshable { await load() }
        .sheetActive(newRelease != nil)
        .sheet(isPresented: Binding(get: { newRelease != nil }, set: { if !$0 { newRelease = nil } })) {
            TaskForm(project: project, release: newRelease ?? "")
        }
    }

    private func group(_ release: JSON) -> some View {
        let list = tasks.filter { $0["projekt"].text == project && $0["release"].text == release.id }
        let done = list.filter { $0.condition == .done }.count
        return VStack(alignment: .leading, spacing: 12) {
            Text(release.id.isEmpty ? "Ohne Release" : release["version"].text + " · " + release.title)
                .font(.headline)
            if !release["ziel"].text.isEmpty { Text(release["ziel"].text) }
            if !release["datum"].text.isEmpty { Text("Zieltermin · " + release["datum"].text).foregroundStyle(.secondary) }
            if !list.isEmpty {
                ProgressView(value: Double(done), total: Double(list.count)).tint(.green)
                Text("\(done) von \(list.count) erledigt").font(.footnote).foregroundStyle(.secondary)
            }
            ForEach(list, id: \.id) { task in TaskRow(task: task, compactRow: true) }
            Button { newRelease = release.id } label: { Label("Aufgabe erstellen", systemImage: "plus") }
                .font(.subheadline.weight(.medium))
        }
        .padding(16).background(.background, in: RoundedRectangle(cornerRadius: 19))
        .overlay { RoundedRectangle(cornerRadius: 19).stroke(Color.hairline) }
    }

    private func load() async {
        failure = nil
        do {
            let loadedProjects = try await model.selection("projects")
            let list = try await model.selection("tasks")
            if !Task.isCancelled {
                projects = loadedProjects
                tasks = list
                if !loadedProjects.contains(where: { $0.id == project }) { project = loadedProjects.first?.id ?? "" }
                loaded = true
            }
        } catch { if !Task.isCancelled { failure = error.localizedDescription } }
    }
}

struct TaskDetail: View {
    let id: String
    @EnvironmentObject private var model: MitteModel
    @StateObject private var job = WriteJob()
    @State private var editing = false
    @State private var startStatus: TaskState?
    @State private var choosingStatus = false
    @State private var response = false
    @State private var reload = UUID()
    @State private var intended: TaskState?
    @State private var projects: [JSON] = []

    var body: some View {
        ServiceView("tasks/" + id) { task in
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    Text(task.title).font(.system(.title, design: .serif, weight: .medium))
                        .accessibilityAddTraits(.isHeader)
                    HStack {
                        PersonImage(name: task["erstelltVon"].text, size: 30)
                        Text("Erstellt von " + task["erstelltVon"].text).font(.subheadline).foregroundStyle(.secondary)
                    }
                    PostText(text: task.content)
                    if !task["umfrage"].dictionary.isEmpty {
                        PollView(id: task.id, template: task["umfrage"], area: "aufgaben")
                    }
                    if let intended, job.conflict {
                        NoticeBox(text: "Deine Auswahl war „\(intended.label)“. Prüfe den aktuellen Status und wähle ihn bei Bedarf erneut.")
                    }
                    features(task)
                    let help = task["hilfe"]
                    if !help.dictionary.isEmpty {
                        NoticeBox(text: ["Hier wird Unterstützung gesucht", help["faehigkeiten"].text,
                                          help["aufwand"].text, help["kontakt"].text,
                                          help["einstieg"].bool ? "Für den Einstieg geeignet" : ""]
                            .filter { !$0.isEmpty }.joined(separator: "\n"))
                    }
                    Text("Kommentare · \(task["kommentare"].list.count)").font(.headline)
                    ForEach(Array(task["kommentare"].list.enumerated()), id: \.offset) { index, comment in
                        CommentView(comment: comment)
                        if !comment["geloescht"].bool && !comment["umfrage"].dictionary.isEmpty {
                            PollView(id: task.id, template: comment["umfrage"], area: "aufgaben", number: index + 1)
                        }
                    }
                }.pageMargin().padding(.vertical, 18)
            }
            .navigationTitle(task.taskNumber)
            .toolbar {
                Button("Bearbeiten", systemImage: "pencil") { startStatus = nil; editing = true }
            }
            .safeAreaInset(edge: .bottom) {
                ComposeButton(title: "Kommentieren") { response = true }
            }
            .sheetActive(editing || response)
            .sheet(isPresented: $editing) {
                TaskForm(task: task, startStatus: startStatus)
            }
            .sheet(isPresented: $response) {
                PostEditor(kind: .comment, entry: task)
            }
        }
        .id(reload)
        .task { projects = (try? await model.selection("projects")) ?? [] }
        .reportsFailure(job)
    }

    private func features(_ task: JSON) -> some View {
        let project = projects.first { $0.id == task["projekt"].text }
        let release = project?["releases"].list.first { $0.id == task["release"].text }
        return VStack(spacing: 12) {
            Button { choosingStatus = true } label: {
                HStack {
                    Text("Status").foregroundStyle(.primary)
                    Spacer()
                    task.condition.symbol
                    Text(task.condition.label)
                    Image(systemName: "chevron.down").font(.caption)
                }
                .frame(minHeight: 44)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(job.active)
            .accessibilityLabel("Status")
            .accessibilityValue(task.condition.label)
            .accessibilityIdentifier("task-status")
            .confirmationDialog("Status ändern", isPresented: $choosingStatus, titleVisibility: .visible) {
                ForEach(TaskState.allCases.filter { $0 != task.condition }, id: \.self) { status in
                    Button(status.label) {
                        if status == .work && task["person"].text.isEmpty {
                            startStatus = .work
                            editing = true
                        } else {
                            Task { await apply(task, to: status) }
                        }
                    }
                }
                Button("Abbrechen", role: .cancel) {}
            }
            Divider()
            LabeledContent("Priorität", value: task.priority)
            Divider()
            LabeledContent("Verantwortlich", value: task["person"].text.isEmpty ? "Niemand" : task["person"].text)
            if let project {
                Divider()
                LabeledContent("Projekt", value: project.title)
            }
            if let release {
                Divider()
                LabeledContent("Release", value: release["version"].text + " · " + release.title)
            }
        }
        .font(.subheadline)
        .padding(16)
        .background(Color.primary.opacity(0.035), in: RoundedRectangle(cornerRadius: 20))
    }

    private func apply(_ task: JSON, to status: TaskState) async {
        intended = status
        let input: JSON = ["fassung": task["fassung"], "status": .string(status.rawValue)]
        if await job.send(model, "tasks/\(id)/status", input, method: "PUT") != nil {
            intended = nil
        } else if job.conflict { reload = UUID() }
    }
}

private struct TaskForm: View {
    @EnvironmentObject private var model: MitteModel
    @Environment(\.dismiss) private var close
    @StateObject private var job = WriteJob()
    @State private var title: String
    @State private var details: String
    @State private var status: TaskState
    @State private var person: String
    @State private var priority: String
    @State private var project: String
    @State private var release: String
    @State private var projects: [JSON] = []
    @State private var members: [JSON] = []
    @State private var previous: JSON
    @State private var loaded = false
    @State private var conflictState: JSON?
    @State private var poll = PollDraft()
    @State private var statusMessage = ""

    init(task: JSON = .null, project: String = "", release: String = "", startStatus: TaskState? = nil) {
        _previous = State(initialValue: task)
        _title = State(initialValue: task.title)
        _details = State(initialValue: task.content)
        _status = State(initialValue: startStatus ?? task.condition)
        _person = State(initialValue: task["person"].text)
        _priority = State(initialValue: task.id.isEmpty ? "normal" : task["prioritaet"].text)
        _project = State(initialValue: task.id.isEmpty ? project : task["projekt"].text)
        _release = State(initialValue: task.id.isEmpty ? release : task["release"].text)
    }

    private var draft: String { "aufgabe/" + previous.id }
    private var changes: [String: JSON] {
        let all: [String: JSON] = [
            "titel": .string(title.trimmed), "inhalt": .string(details),
            "person": .string(person), "projekt": .string(project), "release": .string(release),
            "status": .string(status.rawValue), "prioritaet": .string(priority)
        ]
        var payload = previous.id.isEmpty ? all : all.filter { $0.value.text != previous[$0.key].text }
        if poll.active && previous["umfrage"] == .null { payload["umfrage"] = poll.payload(withTitle: true) }
        return payload
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Aufgabentitel", text: $title, axis: .vertical)
                        .accessibilityIdentifier("task-title")
                    TextField("Beschreibung", text: $details, axis: .vertical).lineLimit(4...12)
                }
                if previous["umfrage"] == .null { PollFields(draft: $poll, withTitle: true) }
                if let conflictState {
                    Section("Zwischenzeitlich geändert") {
                        Text(conflictState.title).font(.headline)
                        Text(conflictState.content)
                        Text(conflictState.condition.label + " · " + conflictState["person"].text)
                        Button("Mit meinen Änderungen weiterarbeiten") { merge(conflictState) }
                    }
                }
                if loaded {
                    parameters
                } else if !statusMessage.isEmpty {
                    RetryView(failure: statusMessage) { await load() }
                } else { ProgressView() }
            }
            .navigationTitle(previous.id.isEmpty ? "Neue Aufgabe" : previous.taskNumber)
            .navigationBarTitleDisplayMode(.inline)
            .task {
                if let text = model.drafts[draft] { details = text }
                if let text = model.drafts[draft + "/title"] { title = text }
                if let previous = PollDraft.parse(model.drafts[draft + "/poll"]) { poll = previous }
                await load()
            }
            .onChange(of: poll) { _, value in model.drafts[draft + "/poll"] = value.secured }
            .onChange(of: details) { _, value in model.drafts[draft] = value }
            .onChange(of: title) { _, value in model.drafts[draft + "/title"] = value }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Schließen") { close() }.disabled(job.active) }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Speichern") { Task { await save() } }
                        .accessibilityIdentifier("save-task")
                        .disabled(!loaded || conflictState != nil || job.active || title.trimmed.isEmpty ||
                                  title.count > 160 || (status == .work && person.isEmpty) || changes.isEmpty ||
                                  (previous["umfrage"] == .null && poll.active && !poll.valid(withTitle: true)))
                }
            }
            .reportsFailure(job)
            .interactiveDismissDisabled(job.active)
        }
    }

    private var parameters: some View {
        Section {
            Picker("Status", selection: $status) {
                ForEach(TaskState.allCases, id: \.self) { s in Text(s.label).tag(s) }
            }
            Picker("Verantwortlich", selection: $person) {
                Text("Niemand").tag("")
                ForEach(members, id: \.identifier) { p in Text(p.name).tag(p.name) }
            }
            if status == .work && person.isEmpty {
                Text("Für „In Arbeit“ muss eine Person zuständig sein.").font(.footnote).foregroundStyle(.secondary)
            }
            Picker("Priorität", selection: $priority) {
                Text("Hoch").tag("hoch")
                Text("Normal").tag("normal")
                Text("Niedrig").tag("niedrig")
            }
            Picker("Projekt", selection: Binding(get: { project }, set: { project = $0; release = "" })) {
                Text("Keines").tag("")
                ForEach(projects, id: \.id) { p in Text(p.title).tag(p.id) }
            }
            if let chosen = projects.first(where: { $0.id == project }) {
                Picker("Release", selection: $release) {
                    Text("Ohne Release").tag("")
                    ForEach(chosen["releases"].list, id: \.id) { r in
                        Text(r["version"].text + " · " + r.title).tag(r.id)
                    }
                }
            }
        } footer: {
            Text("Alle Mitglieder sehen die Aufgabe. Die verantwortliche Person kann eine Benachrichtigung erhalten.")
        }
    }

    private func load() async {
        do {
            statusMessage = ""
            projects = try await model.selection("projects")
            members = try await model.selection("members").filter { !$0["bot"].bool }
            loaded = true
        } catch { if !Task.isCancelled { statusMessage = error.localizedDescription } }
    }

    private func merge(_ fresh: JSON) {
        let parameters = changes
        if parameters["titel"] == nil { title = fresh.title }
        if parameters["inhalt"] == nil { details = fresh.content }
        if parameters["person"] == nil { person = fresh["person"].text }
        if parameters["projekt"] == nil { project = fresh["projekt"].text }
        if parameters["release"] == nil { release = fresh["release"].text }
        if parameters["prioritaet"] == nil { priority = fresh["prioritaet"].text }
        if parameters["status"] == nil { status = fresh.condition }
        previous = fresh
        conflictState = nil
    }

    private func save() async {
        var payload = changes
        if !previous.id.isEmpty { payload["fassung"] = previous["fassung"] }
        let path = previous.id.isEmpty ? "tasks" : "tasks/" + previous.id
        if let fresh = await job.send(model, path, .object(payload), method: previous.id.isEmpty ? "POST" : "PUT") {
            model.drafts[draft] = nil
            model.drafts[draft + "/title"] = nil
            model.drafts[draft + "/poll"] = nil
            close()
            if previous.id.isEmpty { model.show(Destination(.tasks, fresh.id)) }
        } else if job.conflict && !previous.id.isEmpty {
            conflictState = try? await model.load(path)
        }
    }
}
