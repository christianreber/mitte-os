import SwiftUI

struct DiscussionList: View {
    let pollList: Bool
    @State private var fresh = false
    @State private var filter = 0
    @Environment(\.pageMetrics) private var metrics
    @Environment(\.dynamicTypeSize) private var typeSize

    private var picker: some View {
        Picker("Ansicht", selection: $filter) {
            Text("Offen").tag(0)
            Text("Gespeichert").tag(1)
            Text("Abgeschlossen").tag(2)
        }
        .padding(.bottom, 12)
    }

    private var path: String {
        if pollList { return "polls" }
        return ["discussions?abgeschlossen=0", "discussions?gemerkt=1", "discussions?abgeschlossen=1"][filter]
    }

    var body: some View {
        ServiceView(path, pages: true) { list in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    PageTitle(pollList ? "Abstimmungen" : "Diskussionen") { fresh = true }
                        .padding(.bottom, 16)
                    if !pollList {
                        if metrics.narrow || typeSize >= .xLarge { picker.pickerStyle(.menu) }
                        else { picker.pickerStyle(.segmented) }
                    }
                    if list.entries.isEmpty { EmptyNotice(text: "Keine passenden Beiträge") }
                    ForEach(list.entries, id: \.id) { question in
                        AreaLink(value: Destination(.discussions, question.id)) {
                            DiscussionPreview(question: question, large: question.id == list.entries.first?.id)
                        }.buttonStyle(.plain)
                        Divider()
                    }
                }
                .pageMargin()
            }
        }
        .sheetActive(fresh)
        .sheet(isPresented: $fresh) { PostEditor(kind: pollList ? .poll : .question) }
    }
}

private struct DiscussionPreview: View {
    let question: JSON
    let large: Bool
    @Environment(\.pageMetrics) private var metrics
    @Environment(\.dynamicTypeSize) private var typeSize
    private var fresh: Int { max(0, question["beitraege"].list.count - question["gelesen"].integer) }

    var body: some View {
        VStack(alignment: .leading, spacing: 11) {
            AuthorRow(person: question["person"].text, date: question.instant)
            if large, let image = Attachment.firstImageReference(question.content) {
                PostImage(id: image, caption: question.title, preview: true)
            }
            Text(question.title)
                .font(large ? .system(.title2, design: .serif, weight: .medium) : .headline)
            let row = metrics.narrow || typeSize >= .xLarge
                ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6))
                : AnyLayout(HStackLayout(spacing: 14))
            row {
                HStack(spacing: 14) {
                    Label("\(question["punkte"].integer)", systemImage: "arrow.up.arrow.down")
                    Label("\(question["beitraege"].list.count)", systemImage: "bubble.left")
                    Spacer(minLength: 0)
                }
                if !question["umfrage"].dictionary.isEmpty || fresh > 0 {
                    HStack(spacing: 10) {
                        if !question["umfrage"].dictionary.isEmpty { Label("Umfrage", systemImage: "chart.bar") }
                        if fresh > 0 { Text("\(fresh) neu").foregroundStyle(Color.accentColor).fontWeight(.semibold) }
                    }
                }
            }
            .font(.footnote).foregroundStyle(.secondary)
        }
        .padding(.vertical, 16).contentShape(Rectangle())
    }
}

struct AuthorRow: View {
    let person: String
    let date: Date
    var bot = false
    @Environment(\.pageMetrics) private var metrics
    @Environment(\.dynamicTypeSize) private var typeSize
    var body: some View {
        let row = metrics.narrow || typeSize >= .xLarge
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 3))
            : AnyLayout(HStackLayout(spacing: 8))
        HStack(spacing: 8) {
            PersonImage(name: person, size: 28)
            row {
                HStack(spacing: 6) {
                    Text(person).font(.subheadline.weight(.medium))
                    if bot { BotBadge() }
                }.frame(maxWidth: .infinity, alignment: .leading)
                Text(date, style: .relative).font(.caption).foregroundStyle(.secondary)
            }
        }
    }
}

struct CommentView: View {
    let comment: JSON
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            AuthorRow(person: comment["person"].text, date: comment.instant, bot: comment["bot"].bool)
            if comment["geloescht"].bool {
                Text("Beitrag gelöscht").foregroundStyle(.secondary)
            } else {
                PostText(text: comment.content)
            }
        }
    }
}

struct DiscussionDetail: View {
    let id: String
    @EnvironmentObject private var model: MitteModel
    @StateObject private var job = WriteJob()
    @State private var replyTo: Int?
    @State private var editor = false
    @State private var load = UUID()
    @State private var alreadyRead = -1

    var body: some View {
        ServiceView("discussions/" + id) { question in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 16) {
                    Text(question.title).font(.system(.title, design: .serif, weight: .medium))
                        .accessibilityAddTraits(.isHeader)
                    AuthorRow(person: question["person"].text, date: question.instant)
                    if !question["projekt"].text.isEmpty {
                        AreaLink(value: Destination(.projects, question["projekt"].text)) {
                            Label("Zugehöriges Projekt", systemImage: "folder").font(.subheadline)
                        }
                    }
                    PostText(text: question.content)
                    if !question["umfrage"].dictionary.isEmpty {
                        PollView(id: question.id, template: question["umfrage"], completed: question["abgeschlossen"].bool)
                    }
                    reactions(question, question, 0)
                    reply(question)
                }
                .pageMargin().padding(.vertical, 18)
            }
            .navigationTitle(question["abgeschlossen"].bool ? "Abgeschlossen" : "Diskussion")
            .toolbar { settings(question) }
            .safeAreaInset(edge: .bottom) {
                if !question["abgeschlossen"].bool {
                    VStack(spacing: 6) {
                        if !question["bots"].list.isEmpty {
                            BotReadsAlong(names: question["bots"].list.map(\.text)).pageMargin()
                        }
                        ComposeButton(title: "Antwort schreiben") { replyTo = nil; editor = true }
                    }
                }
            }
            .sheetActive(editor)
            .sheet(isPresented: $editor) {
                PostEditor(kind: .response, entry: question, number: replyTo)
            }
        }
        .id(load)
        .onChange(of: job.conflict) { _, conflict in if conflict { load = UUID() } }
        .reportsFailure(job)
    }

    private func reply(_ question: JSON) -> some View {
        let list = question["beitraege"].list
        return ForEach(Array(list.enumerated()), id: \.offset) { index, post in
            if index == question["gelesen"].integer {
                Label("Ab hier neu", systemImage: "arrow.down")
                    .font(.footnote.weight(.medium)).foregroundStyle(.tint)
            }
            Divider()
            if let quote = quote(post["antwortAuf"].integer, list) {
                Text(quote).lineLimit(4).font(.subheadline).foregroundStyle(.secondary)
                    .padding(.leading, 12)
                    .overlay(alignment: .leading) { Rectangle().fill(Color.accentColor).frame(width: 2) }
            }
            CommentView(comment: post)
            if !post["geloescht"].bool {
                if !post["umfrage"].dictionary.isEmpty {
                    PollView(id: question.id, template: post["umfrage"],
                               completed: question["abgeschlossen"].bool, number: index + 1)
                }
                reactions(question, post, index + 1)
            }
            if index + 1 == list.count {
                Color.clear.frame(height: 1)
                    .task(id: list.count) {
                        guard question["gelesen"].integer < list.count, alreadyRead < list.count else { return }
                        alreadyRead = list.count
                        do {
                            _ = try await model.send("discussions/\(id)/preferences",
                                                        ["art": "gelesen", "anzahl": .int(list.count)], method: "PUT")
                        } catch { alreadyRead = -1 }
                    }
            }
        }
    }

    private func quote(_ position: Int, _ list: [JSON]) -> String? {
        guard position > 0, position <= list.count, !list[position - 1]["geloescht"].bool else { return nil }
        let source: JSON = list[position - 1]
        let badge: String = source["bot"].bool ? " · Bot" : ""
        return "\(source["person"].text)\(badge)\n\(source.content)"
    }

    private func reactions(_ question: JSON, _ post: JSON, _ position: Int) -> some View {
        HStack(spacing: 2) {
            ForEach([1, -1], id: \.self) { value in
                let chosenBefore = post["stimme"].integer == value
                Button {
                    let input: JSON = ["fassung": question["fassung"], "nummer": .int(position), "stimme": .int(chosenBefore ? 0 : value)]
                    Task { await job.send(model, "discussions/\(id)/vote", input, method: "PUT") }
                } label: {
                    Image(systemName: value == 1 ? "arrow.up" : "arrow.down")
                        .foregroundStyle(chosenBefore ? Color.accentColor : Color.secondary)
                        .frame(width: 44, height: 44)
                }
                .accessibilityLabel(chosenBefore ? "Bewertung zurücknehmen" : (value == 1 ? "Aufwerten" : "Abwerten"))
                if value == 1 { Text("\(post["punkte"].integer)").monospacedDigit() }
            }
            Spacer()
            if position != 0 && !question["abgeschlossen"].bool {
                Button { replyTo = position; editor = true } label: {
                    Label("Antworten", systemImage: "bubble.left").frame(minHeight: 44)
                }
            }
        }
        .font(.subheadline).disabled(job.active || question["abgeschlossen"].bool)
    }

    private func settings(_ question: JSON) -> some View {
        HStack {
            Button { remember("gemerkt", question) } label: {
                Image(systemName: question["gemerkt"].bool ? "bookmark.fill" : "bookmark")
            }.accessibilityLabel(question["gemerkt"].bool ? "Aus Gespeichert entfernen" : "Speichern")
            Button { remember("abos", question) } label: {
                Image(systemName: question["abo"].bool ? "bell.fill" : "bell")
            }.accessibilityLabel(question["abo"].bool ? "Abo beenden" : "Abonnieren")
        }
        .disabled(job.active)
    }

    private func remember(_ kind: String, _ question: JSON) {
        let active = !question[kind == "abos" ? "abo" : "gemerkt"].bool
        Task {
            await job.send(model, "discussions/\(id)/preferences", ["art": .string(kind), "aktiv": .bool(active)], method: "PUT")
        }
    }
}

struct PollView: View {
    let id: String
    let template: JSON
    var completed = false
    var area = "fragen"
    var number = 0

    private var path: String {
        let suffixQuery = area == "fragen" && number == 0 ? "" : "?bereich=" + area + "&nr=" + String(number)
        return "polls/" + id + suffixQuery
    }
    @EnvironmentObject private var model: MitteModel
    @StateObject private var job = WriteJob()
    @State private var draft: Set<Int>?
    @State private var load = UUID()

    var body: some View {
        ServiceView(path) { result in
            let existing = Set(result["eigene"].list.map(\.integer))
            let choice = draft ?? existing
            VStack(alignment: .leading, spacing: 14) {
                if !template.title.isEmpty { Text(template.title).font(.headline) }
                Label("Unverbindliches Meinungsbild", systemImage: "chart.bar.fill")
                    .font(.headline).foregroundStyle(.tint)
                Text(template["mehrfach"].bool ? "Mehrere Antworten möglich" : "Eine Antwort")
                Text(template["ohneNamen"].bool ? "Ergebnis ohne Namen" : "Die Mitglieder sehen, wie du abstimmst.")
                    .font(.footnote).foregroundStyle(.secondary)
                ForEach(Array(template["optionen"].list.enumerated()), id: \.offset) { index, option in
                    let values = result["ergebnis"].list
                    let votes = index < values.count ? values[index]["anzahl"].integer : 0
                    Button {
                        var e = choice
                        if e.contains(index) { e.remove(index) }
                        else if template["mehrfach"].bool { e.insert(index) }
                        else { e = [index] }
                        draft = e
                    } label: {
                        HStack {
                            Image(systemName: choice.contains(index) ? "checkmark.circle.fill" : "circle")
                            Text(option.text).multilineTextAlignment(.leading)
                            Spacer()
                            Text("\(votes)").monospacedDigit()
                        }.frame(minHeight: 44)
                    }
                    .buttonStyle(.plain).disabled(completed || result["beendet"].bool || job.active)
                    ProgressView(value: Double(votes), total: Double(max(1, result["teilnahmen"].integer)))
                    if template["ohneNamen"] == .bool(false), index < values.count {
                        let names = values[index]["personen"].list.map(\.text)
                        if !names.isEmpty {
                            Text(names.formatted(.list(type: .and))).font(.caption).foregroundStyle(.secondary)
                        }
                    }
                }
                Text("\(result["teilnahmen"].integer) Teilnahmen").foregroundStyle(.secondary)
                if template["frist"].integer > 0 {
                    let deadline = Date(timeIntervalSince1970: Double(template["frist"].integer) / 1000)
                    Text("Frist bis " + deadline.formatted(date: .long, time: .shortened)).font(.footnote)
                }
                if completed || result["beendet"].bool {
                    Text("Abstimmung beendet").font(.subheadline)
                } else {
                    Button(choice.isEmpty ? "Stimme zurückziehen" : "Abstimmen") {
                        Task {
                            let payload: JSON = ["auswahl": .array(choice.sorted().map(JSON.int)), "vorher": result["eigene"]]
                            if await job.send(model, path, payload, method: "PUT") != nil { draft = nil }
                            if job.conflict { draft = nil; load = UUID() }
                        }
                    }
                    .buttonStyle(.borderedProminent).disabled(choice == existing || job.active)
                }
            }
            .padding(16).background(Color.primary.opacity(0.04), in: RoundedRectangle(cornerRadius: 18))
        }
        .id(load)
        .reportsFailure(job)
    }
}
