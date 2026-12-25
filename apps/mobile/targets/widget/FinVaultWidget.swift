// The iPhone widgets (#161, #172, #173). They only draw the snapshot the app saved in the
// shared App Group (src/lib/widget.ts, same field names) and never go online.
import CoreImage.CIFilterBuiltins
import SwiftUI
import WidgetKit

private let appGroup = "group.com.tombomekestudio.finvault"

struct Payment: Decodable {
    let title: String
    let amount: String
    let incoming: Bool
}

struct Palette: Decodable {
    var bg = "#1f1f28"
    var surface = "#2a2a35"
    var text = "#ffffff"
    var text2 = "#c4c4cf"
    var pos = "#34d399"
    // Optional: a snapshot saved by an older version of the app has no such keys.
    var neg: String? = "#f87171"
    var warn: String? = "#fbbf24"
    var accent = "#34d399"
    var onAccent = "#0a0a0f"
}

struct Trend: Decodable {
    let points: [Double]
    let change: String
    let direction: String
}

struct Spending: Decodable {
    struct Month: Decodable { let m: String; let share: Double }
    struct Category: Decodable { let label: String; let amount: String }
    let label: String
    let total: String
    let compare: String
    let months: [Month]
    let top: [Category]
}

struct Goal: Decodable {
    let name: String
    let pct: Int
    let saved: String
    let color: String
}

struct Budget: Decodable {
    let name: String
    let pct: Int
    let left: String
    let state: String
}

struct Upcoming: Decodable {
    let title: String
    let amount: String
    let when: String
    let request: Bool
}

struct Receive: Decodable {
    let code: String
    let name: String
    let iban: String
}

struct Snapshot: Decodable {
    var signedIn = false
    var balance = ""
    var payments: [Payment] = []
    var updated = ""
    var colors = Palette()
    // Optional for the same reason as the colours above.
    var trend: Trend?
    var spending: Spending?
    var goals: [Goal]?
    var budgets: [Budget]?
    var upcoming: [Upcoming]?
    var receive: Receive?

    static func load() -> Snapshot {
        guard let json = UserDefaults(suiteName: appGroup)?.string(forKey: "snapshot"),
              let snapshot = try? JSONDecoder().decode(Snapshot.self, from: Data(json.utf8))
        else { return Snapshot() }
        return snapshot
    }

    static let sample = Snapshot(
        signedIn: true,
        balance: "€ 2.480,50",
        payments: [
            Payment(title: "Salary", amount: "+€ 2.150,00", incoming: true),
            Payment(title: "Groceries", amount: "−€ 42,18", incoming: false),
            Payment(title: "Train ticket", amount: "−€ 16,40", incoming: false),
            Payment(title: "Coffee", amount: "−€ 3,80", incoming: false),
        ],
        updated: "Today, 09:12",
        trend: Trend(
            points: [0.1, 0.1, 0.08, 0.05, 0, 0.62, 0.6, 0.55, 0.5, 0.44, 0.4, 0.36, 0.3, 0.26, 0.22, 0.9, 0.86, 0.95, 0.93, 1],
            change: "+€ 1.204,10", direction: "up"
        ),
        spending: Spending(
            label: "Spent this month", total: "€ 846,20", compare: "€ 1.120,00 in all of last month",
            months: [("Jul", 0.7), ("Aug", 0.95), ("Sep", 0.6), ("Oct", 0.8), ("Nov", 1.0), ("Dec", 0.75)].map { Spending.Month(m: $0.0, share: $0.1) },
            top: [
                Spending.Category(label: "Groceries", amount: "€ 312,40"),
                Spending.Category(label: "Transport", amount: "€ 148,00"),
                Spending.Category(label: "Dining", amount: "€ 96,75"),
            ]
        ),
        goals: [
            Goal(name: "Emergency Fund", pct: 82, saved: "€ 8.200 of € 10.000", color: "#67e4b5"),
            Goal(name: "Japan Trip", pct: 67, saved: "€ 2.680 of € 4.000", color: "#e48067"),
            Goal(name: "New MacBook", pct: 36, saved: "€ 900 of € 2.500", color: "#9b67e4"),
        ],
        budgets: [
            Budget(name: "Dining", pct: 100, left: "€ 12,40 over", state: "over"),
            Budget(name: "Groceries", pct: 86, left: "€ 44,10 left", state: "near"),
            Budget(name: "Transport", pct: 52, left: "€ 72,00 left", state: "ok"),
        ],
        upcoming: [
            Upcoming(title: "Pizza night", amount: "€ 14,50", when: "Requested", request: true),
            Upcoming(title: "Rent", amount: "€ 750,00", when: "1 Jan", request: false),
            Upcoming(title: "Netflix", amount: "€ 12,99", when: "Around 4 Jan", request: false),
        ],
        receive: Receive(code: "FinVault", name: "Your name", iban: "Your IBAN")
    )
}

extension Color {
    init(hex: String) {
        let value = UInt32(hex.dropFirst(), radix: 16) ?? 0
        self.init(
            red: Double((value >> 16) & 0xff) / 255,
            green: Double((value >> 8) & 0xff) / 255,
            blue: Double(value & 0xff) / 255
        )
    }
}

struct Entry: TimelineEntry {
    let date: Date
    let snapshot: Snapshot
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry { Entry(date: .now, snapshot: .sample) }

    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(Entry(date: .now, snapshot: context.isPreview ? .sample : .load()))
    }

    // The app asks for a reload when something changes, so there is no schedule.
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        completion(Timeline(entries: [Entry(date: .now, snapshot: .load())], policy: .never))
    }
}

private func link(_ name: String) -> URL { URL(string: "finvault://open/\(name)")! }

struct ActionLink: View {
    let name: String
    let label: String
    let symbol: String
    let colors: Palette
    var primary = false

    var body: some View {
        Link(destination: link(name)) {
            VStack(spacing: 4) {
                Image(systemName: symbol)
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(Color(hex: primary ? colors.onAccent : colors.text))
                    .frame(width: 42, height: 42)
                    .background(Color(hex: primary ? colors.accent : colors.surface), in: Circle())
                Text(label)
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(Color(hex: colors.text))
            }
            .frame(maxWidth: .infinity)
        }
        .accessibilityLabel(label)
    }
}

struct BalanceView: View {
    @Environment(\.widgetFamily) private var family
    let snapshot: Snapshot

    var body: some View {
        let colors = snapshot.colors
        VStack(alignment: .leading, spacing: 0) {
            Text(snapshot.signedIn ? "Total balance" : "FinVault")
                .font(.footnote.weight(.semibold))
                .foregroundStyle(Color(hex: colors.text2))
            Text(snapshot.signedIn ? snapshot.balance : "Sign in")
                .font(.system(size: family == .systemSmall ? 23 : 30, weight: .heavy))
                .monospacedDigit()
                .lineLimit(1)
                .minimumScaleFactor(0.6)
                .contentTransition(.numericText())
                .foregroundStyle(Color(hex: colors.text))
                .privacySensitive()
            Text(snapshot.signedIn ? snapshot.updated : "Open the app to see your balance")
                .font(.caption2)
                .foregroundStyle(Color(hex: colors.text2))
            Spacer(minLength: 8)
            if family == .systemLarge {
                ForEach(Array(snapshot.payments.prefix(4).enumerated()), id: \.offset) { _, payment in
                    Link(destination: link("activity")) {
                        HStack {
                            Text(payment.title).lineLimit(1).foregroundStyle(Color(hex: colors.text))
                            Spacer()
                            Text(payment.amount)
                                .fontWeight(.bold)
                                .monospacedDigit()
                                .foregroundStyle(Color(hex: payment.incoming ? colors.pos : colors.text))
                        }
                        .font(.subheadline)
                        .privacySensitive()
                        .padding(.vertical, 7)
                    }
                }
                Spacer(minLength: 8)
            }
            // A small widget is one tap target, so it has no buttons.
            if family != .systemSmall {
                HStack(spacing: 0) {
                    ActionLink(name: "send", label: "Send", symbol: "paperplane.fill", colors: colors, primary: true)
                    ActionLink(name: "request", label: "Request", symbol: "arrow.down.left", colors: colors)
                    ActionLink(name: "scan", label: "Scan", symbol: "qrcode.viewfinder", colors: colors)
                    ActionLink(name: "topup", label: "Top up", symbol: "plus", colors: colors)
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .containerBackground(Color(hex: colors.bg), for: .widget)
        .widgetURL(link("home"))
    }
}

struct BalanceWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "Balance", provider: Provider()) { entry in
            BalanceView(snapshot: entry.snapshot)
        }
        .configurationDisplayName("Balance")
        .description("Your total balance, latest payments and quick actions.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}

/// A round lock-screen button that opens the QR scanner. Shows nothing personal.
struct ScanWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "Scan", provider: Provider()) { _ in
            ZStack {
                AccessoryWidgetBackground()
                Image(systemName: "qrcode.viewfinder").font(.title2)
            }
            .containerBackground(.clear, for: .widget)
            .widgetURL(link("scan"))
            .accessibilityLabel("Scan to pay with FinVault")
        }
        .configurationDisplayName("Scan to pay")
        .description("Opens the QR scanner.")
        .supportedFamilies([.accessoryCircular])
    }
}

// MARK: - More kinds (#172, #173)

/// The shared shell: a title, the time of the figures, and the sign-in or empty state.
struct Frame<Content: View>: View {
    @Environment(\.widgetFamily) private var family
    let snapshot: Snapshot
    let title: String
    let to: String
    var empty: String?
    @ViewBuilder let content: () -> Content

    var body: some View {
        let colors = snapshot.colors
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline) {
                Text(title).font(.footnote.weight(.semibold)).lineLimit(1)
                Spacer(minLength: 4)
                if snapshot.signedIn && family != .systemSmall {
                    Text(snapshot.updated).font(.caption2)
                }
            }
            .foregroundStyle(Color(hex: colors.text2))
            if let note = snapshot.signedIn ? empty : "Sign in to FinVault to fill this widget" {
                Text(note).font(.subheadline.weight(.semibold)).foregroundStyle(Color(hex: colors.text))
                Spacer(minLength: 0)
            } else {
                content()
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .containerBackground(Color(hex: colors.bg), for: .widget)
        .widgetURL(link(snapshot.signedIn ? to : "home"))
    }
}

struct Figure: View {
    let text: String
    let colors: Palette

    var body: some View {
        Text(text)
            .font(.system(size: 26, weight: .heavy))
            .monospacedDigit()
            .lineLimit(1)
            .minimumScaleFactor(0.6)
            .contentTransition(.numericText())
            .foregroundStyle(Color(hex: colors.text))
            .privacySensitive()
    }
}

struct TrendLine: Shape {
    let points: [Double]
    var closed = false

    func path(in rect: CGRect) -> Path {
        var path = Path()
        guard points.count > 1 else { return path }
        for (index, value) in points.enumerated() {
            let x = rect.minX + rect.width * CGFloat(index) / CGFloat(points.count - 1)
            let point = CGPoint(x: x, y: rect.maxY - rect.height * CGFloat(value))
            if index == 0 { path.move(to: point) } else { path.addLine(to: point) }
        }
        if closed {
            path.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY))
            path.addLine(to: CGPoint(x: rect.minX, y: rect.maxY))
            path.closeSubpath()
        }
        return path
    }
}

struct TrendView: View {
    let snapshot: Snapshot

    var body: some View {
        let colors = snapshot.colors
        let trend = snapshot.trend
        let down = trend?.direction == "down"
        let line = Color(hex: down ? (colors.neg ?? colors.text) : colors.accent)
        let change = trend?.direction == "up" ? colors.pos : down ? (colors.neg ?? colors.text) : colors.text2
        Frame(snapshot: snapshot, title: "Last 30 days", to: "home", empty: trend == nil ? "Open the app to load your balance" : nil) {
            Figure(text: snapshot.balance, colors: colors)
            Text(trend?.change ?? "")
                .font(.caption.weight(.semibold))
                .foregroundStyle(Color(hex: change))
                .privacySensitive()
            ZStack {
                TrendLine(points: trend?.points ?? [], closed: true).fill(line.opacity(0.14))
                TrendLine(points: trend?.points ?? []).stroke(line, style: StrokeStyle(lineWidth: 2.5, lineCap: .round, lineJoin: .round))
            }
            .frame(maxHeight: .infinity)
            .privacySensitive()
        }
    }
}

struct SpendingView: View {
    @Environment(\.widgetFamily) private var family
    let snapshot: Snapshot

    var body: some View {
        let colors = snapshot.colors
        let spending = snapshot.spending
        if family == .accessoryRectangular {
            VStack(alignment: .leading) {
                Text(spending?.label ?? "FinVault").font(.caption)
                Text(snapshot.signedIn ? spending?.total ?? "–" : "Sign in").font(.title3.weight(.bold)).minimumScaleFactor(0.7).privacySensitive()
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .containerBackground(.clear, for: .widget)
            .widgetURL(link("insights"))
        } else {
            Frame(snapshot: snapshot, title: spending?.label ?? "Spending", to: "insights", empty: spending == nil ? "Open the app to load your spending" : nil) {
                HStack(alignment: .bottom, spacing: 12) {
                    VStack(alignment: .leading, spacing: 2) {
                        Figure(text: spending?.total ?? "", colors: colors)
                        Text(spending?.compare ?? "").font(.caption).foregroundStyle(Color(hex: colors.text2)).lineLimit(2).privacySensitive()
                    }
                    if family != .systemSmall {
                        Spacer(minLength: 0)
                        bars(spending?.months ?? [], colors).frame(width: 96, height: 50)
                    }
                }
                Spacer(minLength: 0)
                if family == .systemSmall {
                    bars(spending?.months ?? [], colors).frame(height: 34)
                } else {
                    ForEach(Array((spending?.top ?? []).prefix(family == .systemLarge ? 3 : 2).enumerated()), id: \.offset) { _, row in
                        HStack {
                            Text(row.label)
                            Spacer()
                            Text(row.amount).fontWeight(.bold).monospacedDigit().privacySensitive()
                        }
                        .font(.subheadline)
                        .foregroundStyle(Color(hex: colors.text))
                    }
                }
            }
        }
    }

    private func bars(_ months: [Spending.Month], _ colors: Palette) -> some View {
        GeometryReader { area in
            HStack(alignment: .bottom, spacing: 6) {
                ForEach(Array(months.enumerated()), id: \.offset) { index, month in
                    RoundedRectangle(cornerRadius: 3)
                        .fill(Color(hex: index == months.count - 1 ? colors.accent : colors.surface))
                        .frame(height: max(4, area.size.height * CGFloat(month.share)))
                }
            }
            .frame(maxHeight: .infinity, alignment: .bottom)
        }
        .privacySensitive()
        .accessibilityHidden(true)
    }
}

struct GoalRing: View {
    let goal: Goal
    let colors: Palette

    var body: some View {
        ZStack {
            Circle().stroke(Color(hex: colors.surface), lineWidth: 8)
            Circle()
                .trim(from: 0, to: CGFloat(goal.pct) / 100)
                .stroke(Color(hex: goal.color), style: StrokeStyle(lineWidth: 8, lineCap: .round))
                .rotationEffect(.degrees(-90))
            Text("\(goal.pct)%")
                .font(.subheadline.weight(.heavy))
                .contentTransition(.numericText())
                .foregroundStyle(Color(hex: colors.text))
        }
        .padding(4)
        .aspectRatio(1, contentMode: .fit)
    }
}

struct GoalsView: View {
    @Environment(\.widgetFamily) private var family
    let snapshot: Snapshot

    var body: some View {
        let colors = snapshot.colors
        let goals = snapshot.goals ?? []
        if family == .accessoryCircular {
            Gauge(value: Double(goals.first?.pct ?? 0), in: 0...100) {
                Image(systemName: "target")
            } currentValueLabel: {
                Text(goals.isEmpty ? "–" : "\(goals[0].pct)%")
            }
            .gaugeStyle(.accessoryCircularCapacity)
            .privacySensitive()
            .containerBackground(.clear, for: .widget)
            .widgetURL(link("goals"))
        } else {
            Frame(snapshot: snapshot, title: "Goals", to: "goals", empty: goals.isEmpty ? "No goals yet. Tap to start one" : nil) {
                HStack(spacing: 10) {
                    ForEach(Array(goals.prefix(family == .systemSmall ? 1 : 3).enumerated()), id: \.offset) { _, goal in
                        VStack(spacing: 2) {
                            GoalRing(goal: goal, colors: colors)
                            Text(goal.name).font(.caption.weight(.semibold)).foregroundStyle(Color(hex: colors.text))
                            if family != .systemSmall {
                                Text(goal.saved).font(.caption2).foregroundStyle(Color(hex: colors.text2)).minimumScaleFactor(0.7)
                            }
                        }
                        .lineLimit(1)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                    }
                }
                .privacySensitive()
            }
        }
    }
}

struct BudgetsView: View {
    @Environment(\.widgetFamily) private var family
    let snapshot: Snapshot

    var body: some View {
        let colors = snapshot.colors
        let budgets = snapshot.budgets ?? []
        Frame(snapshot: snapshot, title: "Budgets this month", to: "budgets", empty: budgets.isEmpty ? "No budgets yet. Tap to set one" : nil) {
            ForEach(Array(budgets.prefix(family == .systemLarge ? 4 : 3).enumerated()), id: \.offset) { _, budget in
                VStack(spacing: 3) {
                    HStack {
                        Text(budget.name).lineLimit(1)
                        Spacer(minLength: 4)
                        Text(family == .systemSmall ? (budget.state == "over" ? "Over" : "\(budget.pct)%") : budget.left)
                            .fontWeight(.bold)
                            .monospacedDigit()
                            .foregroundStyle(Color(hex: budget.state == "over" ? (colors.neg ?? colors.text) : colors.text))
                    }
                    .font(.caption)
                    .foregroundStyle(Color(hex: colors.text))
                    GeometryReader { area in
                        ZStack(alignment: .leading) {
                            Capsule().fill(Color(hex: colors.surface))
                            Capsule().fill(Color(hex: fill(budget.state, colors))).frame(width: area.size.width * CGFloat(budget.pct) / 100)
                        }
                    }
                    .frame(height: 6)
                }
                .privacySensitive()
                .frame(maxHeight: .infinity)
            }
        }
    }

    private func fill(_ state: String, _ colors: Palette) -> String {
        switch state {
        case "over": return colors.neg ?? colors.accent
        case "near": return colors.warn ?? colors.accent
        default: return colors.accent
        }
    }
}

struct UpcomingView: View {
    @Environment(\.widgetFamily) private var family
    let snapshot: Snapshot

    var body: some View {
        let colors = snapshot.colors
        let items = snapshot.upcoming ?? []
        if family == .accessoryRectangular {
            VStack(alignment: .leading) {
                Text(items.first?.when ?? "Coming up").font(.caption)
                Text(snapshot.signedIn ? items.first?.title ?? "Nothing planned" : "Sign in").font(.headline).lineLimit(1)
                Text(items.first?.amount ?? "").font(.caption)
            }
            .privacySensitive()
            .frame(maxWidth: .infinity, alignment: .leading)
            .containerBackground(.clear, for: .widget)
            .widgetURL(link(items.first?.request == true ? "requests" : "scheduled"))
        } else {
            Frame(snapshot: snapshot, title: "Coming up", to: "scheduled", empty: items.isEmpty ? "Nothing planned for the next month" : nil) {
                ForEach(Array(items.prefix(family == .systemLarge ? 4 : 2).enumerated()), id: \.offset) { _, item in
                    Link(destination: link(item.request ? "requests" : "scheduled")) {
                        HStack {
                            VStack(alignment: .leading, spacing: 1) {
                                Text(item.title).font(.subheadline.weight(.semibold)).foregroundStyle(Color(hex: colors.text))
                                Text(item.when).font(.caption).foregroundStyle(Color(hex: item.request ? colors.accent : colors.text2))
                            }
                            Spacer(minLength: 6)
                            Text(item.amount).font(.subheadline.weight(.bold)).monospacedDigit().foregroundStyle(Color(hex: colors.text))
                        }
                        .lineLimit(1)
                    }
                    .privacySensitive()
                    .frame(maxHeight: .infinity)
                }
            }
        }
    }
}

struct ReceiveView: View {
    @Environment(\.widgetFamily) private var family
    let snapshot: Snapshot

    var body: some View {
        let colors = snapshot.colors
        let me = snapshot.receive
        let code = snapshot.signedIn ? qrImage(me?.code ?? "") : nil
        if let code, let me {
            HStack(spacing: 14) {
                // Black on white whatever the theme: scanners need the contrast.
                Image(decorative: code, scale: 1)
                    .interpolation(.none)
                    .resizable()
                    .aspectRatio(1, contentMode: .fit)
                    .padding(8)
                    .background(.white, in: RoundedRectangle(cornerRadius: 10))
                if family != .systemSmall {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Scan to pay me").font(.footnote.weight(.semibold)).foregroundStyle(Color(hex: colors.text2))
                        Text(me.name).font(.headline).foregroundStyle(Color(hex: colors.text)).lineLimit(2)
                        Text(me.iban).font(.caption).foregroundStyle(Color(hex: colors.text2)).lineLimit(2)
                    }
                }
            }
            .privacySensitive()
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("QR code to pay \(me.name)")
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .containerBackground(Color(hex: colors.bg), for: .widget)
            .widgetURL(link("request"))
        } else {
            Frame(snapshot: snapshot, title: "Get paid", to: "request", empty: "Open a euro account to get your QR code") { EmptyView() }
        }
    }

    private func qrImage(_ text: String) -> CGImage? {
        guard !text.isEmpty else { return nil }
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(text.utf8)
        filter.correctionLevel = "M"
        guard let image = filter.outputImage else { return nil }
        return CIContext().createCGImage(image, from: image.extent)
    }
}

struct TrendWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "Trend", provider: Provider()) { TrendView(snapshot: $0.snapshot) }
            .configurationDisplayName("Balance trend")
            .description("Your total balance over the last 30 days.")
            .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct SpendingWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "Spending", provider: Provider()) { SpendingView(snapshot: $0.snapshot) }
            .configurationDisplayName("Spending")
            .description("What you spent this month, next to earlier months.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
    }
}

struct GoalsWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "Goals", provider: Provider()) { GoalsView(snapshot: $0.snapshot) }
            .configurationDisplayName("Goals")
            .description("Progress on your savings goals.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular])
    }
}

struct BudgetsWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "Budgets", provider: Provider()) { BudgetsView(snapshot: $0.snapshot) }
            .configurationDisplayName("Budgets")
            .description("What's left in each budget.")
            .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}

struct UpcomingWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "Upcoming", provider: Provider()) { UpcomingView(snapshot: $0.snapshot) }
            .configurationDisplayName("Coming up")
            .description("Payments about to go out and requests to pay.")
            .supportedFamilies([.systemMedium, .systemLarge, .accessoryRectangular])
    }
}

struct ReceiveWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "Receive", provider: Provider()) { ReceiveView(snapshot: $0.snapshot) }
            .configurationDisplayName("Get paid")
            .description("Your own payment QR code, with your name and IBAN.")
            .supportedFamilies([.systemSmall, .systemMedium])
    }
}

@main
struct FinVaultWidgets: WidgetBundle {
    var body: some Widget {
        BalanceWidget()
        TrendWidget()
        SpendingWidget()
        GoalsWidget()
        BudgetsWidget()
        UpcomingWidget()
        ReceiveWidget()
        ScanWidget()
    }
}
