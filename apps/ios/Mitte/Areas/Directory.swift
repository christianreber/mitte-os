import SwiftUI

struct SearchView: View {
    @State private var input = ""
    @State private var term = ""
    @FocusState private var active: Bool
    @Environment(\.pageMetrics) private var metrics
    @Environment(\.columnSelection) private var columns
    @Environment(\.dynamicTypeSize) private var typeSize
    private let areaByKind: [String: Area] = [
        "tasks": .tasks, "discussions": .discussions, "messages": .messages,
        "projects": .projects, "members": .members, "teams": .teams, "documents": .documentation
    ]

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if !metrics.flat && (!active || !typeSize.isAccessibilitySize) { PageTitle("Suche") }
            HStack(spacing: 10) {
                Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
                TextField("MITTE OS durchsuchen", text: $input)
                    .accessibilityIdentifier("search-input")
                    .focused($active)
                    .textInputAutocapitalization(.never).autocorrectionDisabled().submitLabel(.search)
                    .onSubmit { term = input.trimmed; active = false }
                if !input.isEmpty {
                    Button("Löschen", systemImage: "xmark.circle.fill") { input = ""; term = "" }
                        .labelStyle(.iconOnly).foregroundStyle(.secondary)
                }
            }
            .padding(.horizontal, 15).frame(minHeight: 48).background(Color.primary.opacity(0.06), in: Capsule())
            if term.isEmpty {
                EmptyNotice(text: "Suche nach einem Namen, einer Aufgabe oder einem Thema.", symbol: "text.magnifyingglass")
                Spacer()
            } else if term.count > 160 {
                EmptyNotice(text: "Bitte nutze höchstens 160 Zeichen.")
                Spacer()
            } else {
                ServiceView("search?q=" + term.urlComponent, pages: true) { matches in
                    ScrollView {
                        LazyVStack(alignment: .leading, spacing: 0) {
                            if matches.entries.isEmpty { EmptyNotice(text: "Keine Treffer für „\(term)“") }
                            ForEach(Array(matches.entries.enumerated()), id: \.offset) { _, e in
                                if let area = areaByKind[e["art"].text] {
                                    AreaLink(value: Destination(area, e.id)) {
                                        SearchResultRow(area: area, entry: e, term: term)
                                    }.buttonStyle(.plain)
                                    Divider()
                                }
                            }
                        }
                    }
                    .scrollDismissesKeyboard(.immediately)
                }
            }
        }
        .pageMargin()
        .onChange(of: columns?.entry) { if columns?.entry != nil { active = false } }
        .task(id: input) {
            do {
                try await Task.sleep(for: .milliseconds(350))
                term = input.trimmed
            } catch {}
        }
    }
}

private struct SearchResultRow: View {
    let area: Area
    let entry: JSON
    let term: String
    @Environment(\.pageMetrics) private var metrics
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        HStack(alignment: .top, spacing: metrics.narrow ? 9 : 14) {
            if !typeSize.isAccessibilitySize {
                Image(systemName: area.symbol).foregroundStyle(.secondary)
                    .frame(width: 42, height: 42).background(Color.primary.opacity(0.06), in: RoundedRectangle(cornerRadius: 13))
            }
            VStack(alignment: .leading, spacing: 3) {
                Text(area.title).font(.footnote).foregroundStyle(.secondary)
                highlighted(entry.title).font(.body.weight(.medium))
                if !entry.content.isEmpty {
                    highlighted(entry.content).font(.subheadline).foregroundStyle(.secondary).lineLimit(4)
                }
            }.frame(maxWidth: .infinity, alignment: .leading)
            Image(systemName: "chevron.right").foregroundStyle(.tertiary).font(.footnote)
        }.padding(.vertical, 16).contentShape(Rectangle())
    }

    private func highlighted(_ text: String) -> Text {
        var value = AttributedString(text)
        if let area = value.range(of: term, options: [.caseInsensitive, .diacriticInsensitive]) {
            value[area].backgroundColor = Color.orange.opacity(0.3)
        }
        return Text(value)
    }
}

struct DirectoryView: View {
    let destination: Destination
    @EnvironmentObject private var model: MitteModel
    @State private var payload: [JSON] = []
    @State private var loaded = false
    @State private var failure: String?
    @State private var composing = false
    @State private var search = ""
    @Environment(\.dynamicTypeSize) private var typeSize

    private var members: Bool { [.members, .online, .profile].contains(destination.area) }
    private var path: String {
        switch destination.area {
        case .projects: "projects"
        case .teams: "teams"
        case .decisions: "decisions"
        case .documentation: "documents"
        default: "members"
        }
    }
    private var filtered: [JSON] {
        payload.filter { e in
            (destination.area != .online || e["online"].bool) &&
                (search.isEmpty || [e.name, e.title, e["ort"].text].contains { $0.localizedStandardContains(search) })
        }
    }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 12) {
                if let failure {
                    RetryView(failure: failure) { await load() }
                } else if !loaded {
                    ProgressView().frame(maxWidth: .infinity, minHeight: 120)
                } else if !destination.id.isEmpty || destination.area == .profile {
                    let id = destination.id.isEmpty ? model.me.id : destination.id
                    if let entry = payload.first(where: { $0.id == id }) {
                        detail(entry)
                    } else { EmptyNotice(text: "Dieser Eintrag ist nicht mehr verfügbar.") }
                } else {
                    PageTitle(destination.area.title)
                    if payload.count > 8 {
                        TextField("Filtern", text: $search)
                            .padding(12).background(Color.hairline, in: RoundedRectangle(cornerRadius: 15))
                    }
                    if filtered.isEmpty { EmptyNotice(text: "Keine passenden Einträge") }
                    ForEach(filtered, id: \.id) { entry in
                        AreaLink(value: Destination(members ? .members : destination.area, entry.id)) {
                            row(entry)
                        }
                        .buttonStyle(.plain)
                        Divider()
                    }
                }
            }.pageMargin()
        }
        .task(id: destination) { await load() }
        .refreshable { await load() }
    }

    private func row(_ e: JSON) -> some View {
        HStack(spacing: 13) {
            if members { PersonImage(name: e.name, photo: e["foto"].text) }
            else { Image(systemName: destination.area.symbol).foregroundStyle(.secondary) }
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 6) {
                    Text(e.name.isEmpty ? e.title : e.name).font(.body.weight(.medium))
                    if e["bot"].bool { BotBadge() }
                }
                if members && !e["ort"].text.isEmpty { Text(e["ort"].text).font(.footnote).foregroundStyle(.secondary) }
                if !e["person"].text.isEmpty { Text(e["person"].text).font(.footnote).foregroundStyle(.secondary) }
            }
            Spacer()
            if e["online"].bool { Circle().fill(.green).frame(width: 9, height: 9).accessibilityLabel("Online") }
            Image(systemName: "chevron.right").font(.footnote).foregroundStyle(.tertiary)
        }
        .frame(minHeight: 49)
        .contentShape(Rectangle())
    }

    @ViewBuilder private func detail(_ entry: JSON) -> some View {
        if members {
            PersonImage(name: entry.name, size: 76, photo: entry["foto"].text)
            PageTitle(entry.name)
            if entry["bot"].bool { BotBadge() }
            if entry["online"].bool { Label("Gerade online", systemImage: "circle.fill").foregroundStyle(.green).font(.footnote) }
            if !entry["ort"].text.isEmpty { Label(entry["ort"].text, systemImage: "mappin") }
            if entry.id != model.me.id && !entry["bot"].bool {
                let actions = typeSize >= .xxLarge
                    ? AnyLayout(VStackLayout(alignment: .leading, spacing: 12))
                    : AnyLayout(HStackLayout(spacing: 12))
                actions {
                    Button("Nachricht", systemImage: "envelope") { composing = true }
                        .buttonStyle(.borderedProminent)
                    if model.callsAllowed { CallButton(person: entry) }
                }
                .sheetActive(composing)
                .sheet(isPresented: $composing) { PostEditor(kind: .message, recipients: [entry.name]) }
            }
            PostText(text: entry["beitrag"].text)
        } else {
            PageTitle(entry.title.isEmpty ? entry.name : entry.title)
            if !entry["person"].text.isEmpty {
                Label(entry["person"].text, systemImage: "person").foregroundStyle(.secondary)
            }
            if !entry.content.isEmpty { PostText(text: entry.content) }
            if !entry["ziel"].text.isEmpty { PostText(text: entry["ziel"].text) }
            ForEach(entry["releases"].list, id: \.id) { release in
                Divider()
                Text(release["version"].text + " · " + release.title).font(.headline)
                Text(release["ziel"].text)
            }
            if destination.area == .projects { NavigationLink("Zur Roadmap", value: Destination(.roadmap, entry.id)) }
            if destination.area == .decisions { NavigationLink("Zur Diskussion", value: Destination(.discussions, entry.id)) }
            ForEach(Array(entry["mitglieder"].list.enumerated()), id: \.offset) { _, person in
                HStack { PersonImage(name: person.text); Text(person.text) }
            }
        }
    }

    private func load() async {
        failure = nil
        do {
            let list = try await model.selection(path)
            try Task.checkCancellation()
            payload = list
            loaded = true
        } catch { if !Task.isCancelled { failure = error.localizedDescription } }
    }
}
