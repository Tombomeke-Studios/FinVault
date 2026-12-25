// The iPhone widgets (#161). They only draw the snapshot the app saved in the
// shared App Group (src/lib/widget.ts, same field names) and never go online.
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
    var accent = "#34d399"
    var onAccent = "#0a0a0f"
}

struct Snapshot: Decodable {
    var signedIn = false
    var balance = ""
    var payments: [Payment] = []
    var updated = ""
    var colors = Palette()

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
        updated: "Today, 09:12"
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

@main
struct FinVaultWidgets: WidgetBundle {
    var body: some Widget {
        BalanceWidget()
        ScanWidget()
    }
}
