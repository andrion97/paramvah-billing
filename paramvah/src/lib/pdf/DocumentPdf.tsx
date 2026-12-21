import { Document, Font, Page, Path, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import { MM, type Margins, type PageSize, type RenderModel } from "./model";
import { APP_NAME } from "../brand";

let fontsReady = false;
/** Registers Inter (includes the ₹ sign). `base` is the site origin in the browser, or a folder path in Node. */
export function registerFonts(base: string) {
  if (fontsReady) return;
  const f = (n: string) => `${base.replace(/\/$/, "")}/fonts/${n}`;
  Font.register({
    family: "Inter",
    fonts: [
      { src: f("Inter-400Regular.ttf"), fontWeight: 400 },
      { src: f("Inter-400Regular_Italic.ttf"), fontWeight: 400, fontStyle: "italic" },
      { src: f("Inter-600SemiBold.ttf"), fontWeight: 600 },
      { src: f("Inter-700Bold.ttf"), fontWeight: 700 },
    ],
  });
  Font.registerHyphenationCallback((word) => [word]);
  fontsReady = true;
}

const s = StyleSheet.create({
  page: { fontFamily: "Inter", fontSize: 9, color: "#222222" },
  body: {},
  title: { fontSize: 14, fontWeight: 700, textAlign: "center", marginBottom: 10, letterSpacing: 0.6 },
  metaRow: { flexDirection: "row", marginBottom: 10 },
  metaHead: { fontSize: 8, fontWeight: 700, letterSpacing: 0.8, marginBottom: 2 },
  metaKV: { flexDirection: "row", marginBottom: 1.5 },
  metaK: { width: "42%", fontWeight: 600 },
  metaV: { width: "58%" },
  table: { borderWidth: 0.5, borderColor: "#C9C9CF" },
  tr: { flexDirection: "row", borderBottomWidth: 0.5, borderColor: "#C9C9CF" },
  th: { paddingVertical: 4, paddingHorizontal: 4, color: "#FFFFFF", fontWeight: 600 },
  td: { paddingVertical: 3.5, paddingHorizontal: 4 },
  totals: { marginTop: 6, marginLeft: "48%" },
  totRow: { flexDirection: "row", paddingVertical: 2.5, paddingHorizontal: 6 },
  totK: { width: "55%" },
  totV: { width: "45%", textAlign: "right" },
  words: { marginTop: 6, fontStyle: "italic" },
  secTitle: { fontSize: 10, fontWeight: 700, marginTop: 10, marginBottom: 2 },
  sign: { marginTop: 18, alignItems: "flex-end" },
});

export function DocumentPdf({ model, page, margins, showPageNumbers = true }: {
  model: RenderModel; page: PageSize; margins: Margins; showPageNumbers?: boolean;
}) {
  const cols = model.table.columns;
  const totalW = cols.reduce((a, c) => a + (Number(c.width) || 0), 0) || 100;
  const pct = (w: number) => `${((Number(w) || 0) / totalW) * 100}%`;
  const fontSize = cols.length > 10 ? 7 : cols.length > 8 ? 7.8 : 8.6;
  const pad = {
    paddingTop: margins.top * MM, paddingBottom: margins.bottom * MM,
    paddingLeft: margins.left * MM, paddingRight: margins.right * MM,
  };
  return (
    <Document title={model.title} creator={APP_NAME} producer={APP_NAME}>
      <Page size={[page.width, page.height]} style={[s.page, pad]} wrap>
        {/* Note: lineHeight on <Page> or a wrapper stops fixed page numbers from rendering, so it is not used. */}
        <View style={s.body}>
        <Text style={[s.title, { color: model.accent }]}>{model.title}</Text>

        <View style={s.metaRow} wrap={false}>
          {model.parties.map((p, pi) => (
            <View key={pi} style={{ width: model.parties.length > 1 ? "30%" : "56%", paddingRight: 8 }}>
              <Text style={[s.metaHead, { color: model.accent }]}>{p.heading.toUpperCase()}</Text>
              {p.lines.map((l, i) => (
                <Text key={i} style={i === 0 ? { fontWeight: 700 } : undefined}>{l}</Text>
              ))}
            </View>
          ))}
          <View style={{ width: model.parties.length > 1 ? "40%" : "44%" }}>
            {model.right.map(([k, v], i) => (
              <View key={i} style={s.metaKV}>
                <Text style={s.metaK}>{k}</Text>
                <Text style={s.metaV}>{v}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={[s.table, { fontSize }]}>
          {/* Repeats at the top of every page the table runs onto */}
          <View style={[s.tr, { backgroundColor: model.dark }]} fixed>
            {cols.map((c, i) => (
              <Text key={i} style={[s.th, { width: pct(c.width), textAlign: "center" }]}>{c.label}</Text>
            ))}
          </View>
          {model.table.rows.map((r, ri) => (
            <View key={ri} style={[s.tr, ri % 2 ? { backgroundColor: "#F6F6F8" } : {}]} wrap={false}>
              {cols.map((c, ci) => (
                <Text key={ci} style={[s.td, { width: pct(c.width), textAlign: c.align }]}>{r[ci] ?? ""}</Text>
              ))}
            </View>
          ))}
        </View>

        <View wrap={false}>
          <View style={s.totals}>
            {model.totals.map(([k, v, strong], i) => (
              <View key={i} style={[s.totRow, strong ? { backgroundColor: model.accent, color: "#FFFFFF", fontWeight: 700 } : {}]}>
                <Text style={s.totK}>{k}</Text>
                <Text style={s.totV}>{v}</Text>
              </View>
            ))}
          </View>
          {model.amountWords ? (
            <Text style={s.words}><Text style={{ fontWeight: 700, fontStyle: "normal" }}>Amount in words: </Text>{model.amountWords}</Text>
          ) : null}
        </View>

        {model.sections.filter((x) => x.text || x.signature).map((sec, i) => sec.signature ? (
          <View key={i} style={s.sign} wrap={false}>
            <Text style={{ fontWeight: 700 }}>{sec.signature.forLine}</Text>
            <Text style={{ marginTop: 34 }}>{sec.signature.name || ""}</Text>
            <Text style={{ color: "#555555" }}>{sec.signature.title || "Authorised Signatory"}</Text>
          </View>
        ) : sec.kind === "bank" && model.payQr ? (
          <View key={i} wrap={false} style={{ flexDirection: "row", alignItems: "flex-start" }}>
            <View style={{ flexGrow: 1, flexShrink: 1 }}>
              <Text style={[s.secTitle, { color: model.accent }]}>{sec.title}</Text>
              <Text>{sec.text}</Text>
            </View>
            <PayQr qr={model.payQr} />
          </View>
        ) : (
          <View key={i} wrap={false}>
            <Text style={[s.secTitle, { color: model.accent }]}>{sec.title}</Text>
            <Text>{sec.text}</Text>
          </View>
        ))}

        {model.signature ? (
          <View style={s.sign} wrap={false}>
            <Text style={{ fontWeight: 700 }}>{model.signature.forLine}</Text>
            <Text style={{ marginTop: 34 }}>{model.signature.name || ""}</Text>
            <Text style={{ color: "#555555" }}>{model.signature.title || "Authorised Signatory"}</Text>
          </View>
        ) : null}
        </View>

        {model.watermark ? (
          <Text fixed style={{ position: "absolute", top: page.height / 2 - 40, left: 0, right: 0, textAlign: "center", fontSize: 72, fontWeight: 700, color: "#000000", opacity: 0.06, transform: "rotate(-30deg)" }}>
            {model.watermark}
          </Text>
        ) : null}

        {showPageNumbers ? (
          <Text
            fixed
            style={{ position: "absolute", bottom: Math.max(6, margins.bottom * MM - 14), right: margins.right * MM, fontSize: 7.5, color: "#777777" }}
            render={({ pageNumber, totalPages }) => (totalPages > 1 ? `Page ${pageNumber} of ${totalPages}` : "")}
          />
        ) : null}
      </Page>
    </Document>
  );
}

/** UPI QR (quiet zone included) with a short caption underneath. */
function PayQr({ qr }: { qr: NonNullable<RenderModel["payQr"]> }) {
  const n = qr.rows.length, quiet = 2, size = 74;
  let d = "";
  qr.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] !== "1") continue;
      let run = 1;
      while (x + run < row.length && row[x + run] === "1") run++;
      d += `M${x + quiet} ${y + quiet}h${run}v1h-${run}z`;
      x += run - 1;
    }
  });
  return (
    <View style={{ width: size + 18, alignItems: "center", marginTop: 10, marginLeft: 10 }}>
      <Svg width={size} height={size} viewBox={`0 0 ${n + quiet * 2} ${n + quiet * 2}`}>
        <Path d={d} fill="#000000" />
      </Svg>
      {qr.caption.map((t, i) => (
        <Text key={i} style={{ fontSize: i ? 8.5 : 6.8, fontWeight: i ? 700 : 400, color: i ? "#222222" : "#555555", textAlign: "center", marginTop: i ? 1 : 2 }}>{t}</Text>
      ))}
    </View>
  );
}
