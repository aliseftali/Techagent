import { useState, useEffect, useRef } from "react";

// ─── Kategoriler (renk: şerit/vurgu, ink: açık zeminde okunur ton) ───
const CATS = {
  "yapay-zeka": { label: "Yapay Zeka", sub: "Yapay Zeka · Veri · Algoritma", color: "#34C759", ink: "#1B7A3A" },
  uzay:         { label: "Uzay",       sub: "Uzay · Astronomi · Keşif",      color: "#AF52DE", ink: "#8E30C9" },
  bilim:        { label: "Bilim",      sub: "Fizik · Quantum · Teori",       color: "#FFD60A", ink: "#A07800" },
  donanim:      { label: "Donanım",    sub: "Donanım · Devre · Chip",        color: "#007AFF", ink: "#0064D2" },
  guvenlik:     { label: "Güvenlik",   sub: "Güvenlik · Tehdit · Savunma",   color: "#FF3B30", ink: "#D7261B" },
  girisim:      { label: "Girişim",    sub: "Girişim · İş · Yatırım",        color: "#30B0C7", ink: "#1B8FA6" },
  oyun:         { label: "Oyun",       sub: "Oyun · Mobil · Konsol",         color: "#FF9500", ink: "#C46A00" },
  kultur:       { label: "Kültür",     sub: "Platform · Viral · Pop Kültür", color: "#FF2D55", ink: "#D61A44" },
};
const CAT_KEYS = Object.keys(CATS);
const COLS = [
  { key: "fikir",      label: "Fikir" },
  { key: "islem",      label: "İşlem" },
  { key: "paylasildi", label: "Paylaşıldı" },
];
const STORAGE_KEY = "editor-asistan-v1";
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const SF = "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif";
const C = {
  bg: "#F5F5F7", card: "#FFFFFF", panel: "#ECECF0",
  text: "#1D1D1F", sub: "#6E6E73", faint: "#AEAEB2",
  line: "#E5E5EA", blue: "#0071E3", red: "#FF3B30",
};
const shadow = "0 1px 2px rgba(0,0,0,0.04), 0 2px 8px rgba(0,0,0,0.06)";
const shadowLg = "0 8px 20px rgba(0,0,0,0.10), 0 24px 60px rgba(0,0,0,0.16)";

// ─── Haber kaynakları (6 grup × 5 haber = 30, paralel taranır) ──
const NEWS_PER_GROUP = 5;
const SOURCE_GROUPS = [
  { name: "Yerli Teknoloji & Girişim", sources: "Webrazzi, ShiftDelete.Net, Webtekno, Log.com.tr, Tamindir, Egirişim", hint: "Türkiye'den teknoloji, girişim, yatırım ve mobil haberleri" },
  { name: "Yerli Donanım & Oyun", sources: "DonanımHaber, Technopat, Oyungezer, LeaderGamer, Merlin'in Kazanı", hint: "Türkiye'den donanım, chip, oyun ve e-spor haberleri" },
  { name: "Global Teknoloji", sources: "The Verge, TechCrunch, Ars Technica, Wired, Engadget, VentureBeat", hint: "yapay zeka, donanım, chip, platformlar ve girişim/yatırım haberleri" },
  { name: "Bilim & Uzay", sources: "Space.com, NASA, Phys.org, Quanta Magazine, ScienceAlert, New Scientist", hint: "uzay, astronomi, keşif, fizik, quantum ve bilim haberleri" },
  { name: "Siber Güvenlik", sources: "The Hacker News, BleepingComputer, Dark Reading, SecurityWeek, Krebs on Security", hint: "siber güvenlik, tehdit, sızıntı ve savunma haberleri" },
  { name: "Oyun & Pop Kültür", sources: "IGN, GameSpot, Eurogamer, PC Gamer, Polygon, Kotaku", hint: "oyun, konsol, e-spor, platformlar ve viral pop kültür haberleri" },
];

// ─── Sağlam JSON ayrıştırma (kesik yanıtları da kurtarır) ─────
function parseItems(text) {
  const clean = text.replace(/```json|```/g, "").trim();
  const start = clean.indexOf("[");
  if (start === -1) return [];
  const body = clean.slice(start);
  const end = body.lastIndexOf("]");
  if (end !== -1) {
    try { return JSON.parse(body.slice(0, end + 1)); } catch (e) { /* devam */ }
  }
  const lastObj = body.lastIndexOf("}");
  if (lastObj > 0) {
    try { return JSON.parse(body.slice(0, lastObj + 1) + "]"); } catch (e) { /* boş */ }
  }
  return [];
}

const validItem = (n) =>
  n && typeof n.title === "string" && n.title.length > 5 &&
  typeof n.url === "string" && n.url.startsWith("http") && CATS[n.category];

async function fetchGroup(group) {
  const now = new Date();
  const prompt = `GÖREV: Şu sitelerin SON 48 SAATTE (bugün ${now.toLocaleDateString("tr-TR")} ve dünkü) yayımladığı en önemli/trend ${NEWS_PER_GROUP} haberi bul: ${group.sources}. Odak: ${group.hint}.

HIZ KURALI: En fazla 2 web araması yap. İlk aramada yeterli haber bulursan ikinciyi yapma, hemen JSON üret.

ÇIKTI KURALLARI:
- Yanıtın SADECE geçerli bir JSON dizisi olsun. Öncesinde ve sonrasında hiçbir açıklama, giriş cümlesi veya markdown olmasın.
- TAM ${NEWS_PER_GROUP} farklı haber. 48 saatten eski haberleri ASLA dahil etme; emin değilsen o haberi atla.
- url alanı arama sonuçlarındaki GERÇEK haber bağlantısı olmalı; asla uydurma veya tahmini URL yazma.
- title: Türkçe, en fazla 9 kelime. summary: tek cümle Türkçe, en fazla 10 kelime. source: site adı.
- category TAM OLARAK şunlardan biri: yapay-zeka, uzay, bilim, donanim, guvenlik, girisim, oyun, kultur.

Format: [{"title":"...","summary":"...","source":"...","url":"https://...","category":"..."}]`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 75000); // 75 sn üst sınır
  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: ctrl.signal,
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 1000,
        messages: [{ role: "user", content: prompt }],
        tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 2 }],
      }),
    });
    const data = await response.json();
    const text = (data.content || [])
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("\n");
    return parseItems(text).filter(validItem).map((n) => ({ ...n, id: uid(), group: group.name }));
  } finally {
    clearTimeout(timer);
  }
}

const normTitle = (t) => (t || "").toLowerCase().replace(/\s+/g, " ").trim();
function mergeNews(prev, items) {
  const urls = new Set(prev.map((n) => n.url));
  const titles = new Set(prev.map((n) => normTitle(n.title)));
  const fresh = items.filter((n) => !urls.has(n.url) && !titles.has(normTitle(n.title)));
  return [...prev, ...fresh];
}

// ─── Küçük parçalar ──────────────────────────────────────────
function CatTag({ cat, small }) {
  const c = CATS[cat] || CATS.kultur;
  return (
    <span style={{
      fontSize: small ? 11 : 12, fontWeight: 600, letterSpacing: "-0.01em",
      color: c.ink, background: c.color + "1F",
      padding: small ? "3px 9px" : "4px 11px", borderRadius: 999, whiteSpace: "nowrap",
    }}>{c.label}</span>
  );
}

function Eyebrow({ children, style }) {
  return (
    <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", color: C.faint, ...style }}>
      {children}
    </div>
  );
}

// ─── Ana uygulama ────────────────────────────────────────────
export default function EditorAsistan() {
  const [tab, setTab] = useState("haberler");
  const [news, setNews] = useState([]);
  const [board, setBoard] = useState({ fikir: [], islem: [], paylasildi: [] });
  const [savedUrls, setSavedUrls] = useState([]);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("hepsi");
  const [modal, setModal] = useState(null);
  const [ready, setReady] = useState(false);
  const dragRef = useRef(null);

  // Yükle
  useEffect(() => {
    (async () => {
      try {
        const r = await window.storage.get(STORAGE_KEY);
        if (r && r.value) {
          const s = JSON.parse(r.value);
          if (s.board) setBoard(s.board);
          if (s.news) setNews(s.news);
          if (s.savedUrls) setSavedUrls(s.savedUrls);
        }
      } catch (e) { /* ilk açılış */ }
      setReady(true);
    })();
  }, []);

  // Kaydet
  useEffect(() => {
    if (!ready) return;
    (async () => {
      try {
        await window.storage.set(STORAGE_KEY, JSON.stringify({ board, news, savedUrls }));
      } catch (e) { console.error("kayıt hatası", e); }
    })();
  }, [board, news, savedUrls, ready]);

  // Tarama: 6 grup paralel + boş dönenler için tek sefer otomatik yeniden deneme
  const loadNews = async () => {
    setLoading(true); setError(""); setNews([]); setProgress(0);
    const failed = [];

    await Promise.allSettled(
      SOURCE_GROUPS.map(async (g) => {
        try {
          const items = await fetchGroup(g);
          if (items.length) setNews((prev) => mergeNews(prev, items));
          else failed.push(g);
        } catch (e) { failed.push(g); }
        setProgress((p) => p + 1);
      })
    );

    if (failed.length) {
      await Promise.allSettled(
        failed.map(async (g, i) => {
          try {
            const items = await fetchGroup(g);
            if (items.length) { setNews((prev) => mergeNews(prev, items)); failed[i] = null; }
          } catch (e) { /* kaldı */ }
        })
      );
    }

    const stillFailed = failed.filter(Boolean);
    setNews((current) => {
      if (!current.length) setError("Kaynaklara şu an ulaşılamıyor. Birkaç saniye sonra tekrar dene.");
      else if (stillFailed.length) setError(`${stillFailed.map((g) => g.name).join(", ")} yanıt vermedi; kalan kaynaklar yüklendi.`);
      return current;
    });
    setLoading(false);
  };

  const saveToBoard = (n) => {
    if (savedUrls.includes(n.url)) return;
    const card = { id: uid(), title: n.title, summary: n.summary || "", source: n.source || "", url: n.url || "", category: n.category, notes: "", addedAt: new Date().toLocaleDateString("tr-TR") };
    setBoard((b) => ({ ...b, fikir: [card, ...b.fikir] }));
    setSavedUrls((s) => [...s, n.url]);
  };

  const moveCard = (cardId, from, to) => {
    setBoard((b) => {
      const card = b[from].find((c) => c.id === cardId);
      if (!card) return b;
      return { ...b, [from]: b[from].filter((c) => c.id !== cardId), [to]: [card, ...b[to]] };
    });
    if (modal && modal.cardId === cardId) setModal({ colKey: to, cardId });
  };

  const updateCard = (colKey, cardId, patch) =>
    setBoard((b) => ({ ...b, [colKey]: b[colKey].map((c) => (c.id === cardId ? { ...c, ...patch } : c)) }));

  const deleteCard = (colKey, cardId) => {
    setBoard((b) => ({ ...b, [colKey]: b[colKey].filter((c) => c.id !== cardId) }));
    setModal(null);
  };

  const addManualCard = (title) => {
    const card = { id: uid(), title, summary: "", source: "Manuel", url: "", category: "kultur", notes: "", addedAt: new Date().toLocaleDateString("tr-TR") };
    setBoard((b) => ({ ...b, fikir: [card, ...b.fikir] }));
  };

  const visibleNews = filter === "hepsi" ? news : news.filter((n) => n.category === filter);
  const boardCount = COLS.reduce((s, c) => s + board[c.key].length, 0);
  const modalCard = modal ? board[modal.colKey].find((c) => c.id === modal.cardId) : null;

  return (
    <div style={{ minHeight: "100vh", background: C.bg, color: C.text, fontFamily: SF, WebkitFontSmoothing: "antialiased" }}>
      {/* Buzlu cam başlık */}
      <header style={{
        position: "sticky", top: 0, zIndex: 20,
        background: "rgba(245,245,247,0.78)", backdropFilter: "saturate(180%) blur(20px)",
        WebkitBackdropFilter: "saturate(180%) blur(20px)", borderBottom: `1px solid ${C.line}`,
      }}>
        <div style={{ maxWidth: 1120, margin: "0 auto", padding: "14px 24px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 12 }}>
            <h1 style={{ fontSize: 21, fontWeight: 700, letterSpacing: "-0.022em", margin: 0 }}>Anasayfa</h1>
            <span style={{ fontSize: 13, color: C.sub }}>
              {new Date().toLocaleDateString("tr-TR", { day: "numeric", month: "long" })}
            </span>
          </div>
          {/* Segmentli kontrol */}
          <div style={{ display: "flex", background: "#E3E3E8", borderRadius: 10, padding: 2 }}>
            {[["haberler", "Haber Akışı"], ["pano", boardCount ? `Görev Panosu · ${boardCount}` : "Görev Panosu"]].map(([k, l]) => (
              <button key={k} onClick={() => setTab(k)} style={{
                border: "none", cursor: "pointer", padding: "7px 16px", borderRadius: 8,
                fontFamily: SF, fontSize: 13, fontWeight: 600, letterSpacing: "-0.01em",
                background: tab === k ? "#FFFFFF" : "transparent",
                color: tab === k ? C.text : C.sub,
                boxShadow: tab === k ? "0 1px 3px rgba(0,0,0,0.10)" : "none",
                transition: "background .18s, color .18s",
              }}>{l}</button>
            ))}
          </div>
        </div>
        {/* İnce ilerleme çubuğu */}
        {loading && (
          <div style={{ height: 2, background: "transparent" }}>
            <div style={{ height: 2, width: `${(progress / SOURCE_GROUPS.length) * 100}%`, background: C.blue, transition: "width .4s ease", borderRadius: 2 }} />
          </div>
        )}
      </header>

      <main style={{ maxWidth: 1120, margin: "0 auto", padding: "28px 24px 60px" }}>
        {tab === "haberler" ? (
          <NewsTab news={visibleNews} total={news.length} loading={loading} error={error} progress={progress}
            filter={filter} setFilter={setFilter} onLoad={loadNews}
            onSave={saveToBoard} savedUrls={savedUrls} />
        ) : (
          <BoardTab board={board} onOpen={(colKey, cardId) => setModal({ colKey, cardId })}
            onMove={moveCard} onAdd={addManualCard} dragRef={dragRef} />
        )}
      </main>

      {modalCard && (
        <CardModal card={modalCard} colKey={modal.colKey}
          onClose={() => setModal(null)}
          onMove={(to) => moveCard(modalCard.id, modal.colKey, to)}
          onNotes={(v) => updateCard(modal.colKey, modalCard.id, { notes: v })}
          onDelete={() => deleteCard(modal.colKey, modalCard.id)} />
      )}
    </div>
  );
}

// ─── Haber sekmesi ───────────────────────────────────────────
function NewsTab({ news, total, loading, error, progress, filter, setFilter, onLoad, onSave, savedUrls }) {
  return (
    <div>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 14, marginBottom: 18 }}>
        <div>
          <h2 style={{ fontSize: 28, fontWeight: 700, letterSpacing: "-0.025em", margin: "0 0 4px" }}>Son 48 saat</h2>
          <p style={{ color: C.sub, fontSize: 14, margin: 0, maxWidth: 520, lineHeight: 1.45 }}>
            Yerli ve yabancı kaynaklardan trend haberler. Beğendiğini Fikir panosuna gönder.
          </p>
        </div>
        <button onClick={onLoad} disabled={loading} style={{
          fontFamily: SF, fontSize: 14, fontWeight: 600, letterSpacing: "-0.01em",
          cursor: loading ? "default" : "pointer",
          background: loading ? "#D8D8DD" : C.blue, color: loading ? C.sub : "#FFFFFF",
          border: "none", padding: "10px 22px", borderRadius: 999,
          transition: "background .18s, transform .12s",
        }}
          onMouseDown={(e) => !loading && (e.currentTarget.style.transform = "scale(0.97)")}
          onMouseUp={(e) => (e.currentTarget.style.transform = "scale(1)")}
          onMouseLeave={(e) => (e.currentTarget.style.transform = "scale(1)")}
        >{loading ? `Taranıyor ${progress}/${SOURCE_GROUPS.length}` : total ? "Akışı Yenile" : "Haberleri Getir"}</button>
      </div>

      {/* Kategori filtreleri */}
      <div style={{ display: "flex", gap: 7, flexWrap: "wrap", marginBottom: 22 }}>
        <FilterChip active={filter === "hepsi"} ink={C.text} label="Tümü" onClick={() => setFilter("hepsi")} />
        {CAT_KEYS.map((k) => (
          <FilterChip key={k} active={filter === k} ink={CATS[k].ink} label={CATS[k].label} onClick={() => setFilter(k)} />
        ))}
      </div>

      {error && (
        <div style={{
          fontSize: 13, fontWeight: 500, marginBottom: 16, padding: "10px 14px", borderRadius: 12,
          background: error.startsWith("Kaynaklara") ? "#FF3B3014" : "#FFD60A20",
          color: error.startsWith("Kaynaklara") ? "#C2271D" : "#8A6A00",
        }}>{error}</div>
      )}

      {total > 0 && (
        <Eyebrow style={{ marginBottom: 12 }}>{news.length} / {total} haber</Eyebrow>
      )}

      {loading && !total && (
        <div style={{ padding: "70px 0", textAlign: "center", color: C.sub, fontSize: 14 }}>
          {SOURCE_GROUPS.length} kaynak grubu aynı anda taranıyor.<br />
          <span style={{ fontSize: 13, color: C.faint }}>Haberler geldikçe burada belirecek.</span>
        </div>
      )}

      {!loading && !total && !error && (
        <div style={{ background: C.card, borderRadius: 18, boxShadow: shadow, padding: "70px 24px", textAlign: "center" }}>
          <div style={{ fontSize: 17, fontWeight: 600, letterSpacing: "-0.02em", marginBottom: 6 }}>Akış boş</div>
          <div style={{ color: C.sub, fontSize: 14 }}>Son 48 saatin haberlerini indekslemek için <b>Haberleri Getir</b>'e dokun.</div>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 330px), 1fr))", gap: 16 }}>
        {news.map((n) => {
          const c = CATS[n.category];
          const saved = savedUrls.includes(n.url);
          return (
            <article key={n.id}
              style={{
                background: C.card, borderRadius: 16, boxShadow: shadow,
                borderLeft: `4px solid ${c.color}`,
                padding: "16px 18px", display: "flex", flexDirection: "column", gap: 9,
                transition: "transform .15s ease, box-shadow .15s ease",
              }}
              onMouseEnter={(e) => { e.currentTarget.style.transform = "translateY(-2px)"; e.currentTarget.style.boxShadow = "0 4px 10px rgba(0,0,0,0.07), 0 10px 24px rgba(0,0,0,0.08)"; }}
              onMouseLeave={(e) => { e.currentTarget.style.transform = "translateY(0)"; e.currentTarget.style.boxShadow = shadow; }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <CatTag cat={n.category} small />
                <span style={{ fontSize: 12, color: C.faint, fontWeight: 500 }}>{n.source}</span>
              </div>
              <h3 style={{ fontSize: 16, fontWeight: 600, letterSpacing: "-0.018em", margin: 0, lineHeight: 1.32 }}>{n.title}</h3>
              <p style={{ fontSize: 13.5, color: C.sub, margin: 0, lineHeight: 1.5, flex: 1 }}>{n.summary}</p>
              <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                <button onClick={() => onSave(n)} disabled={saved} style={{
                  flex: 1, fontFamily: SF, fontSize: 13, fontWeight: 600, letterSpacing: "-0.01em",
                  cursor: saved ? "default" : "pointer",
                  background: saved ? c.color + "1F" : "#F2F2F7", color: saved ? c.ink : C.text,
                  border: "none", padding: "9px 12px", borderRadius: 999, transition: "background .15s",
                }}>{saved ? "✓ Fikir panosunda" : "Panoya Ekle"}</button>
                {n.url && (
                  <a href={n.url} target="_blank" rel="noopener noreferrer" style={{
                    fontSize: 13, fontWeight: 600, letterSpacing: "-0.01em", color: C.blue,
                    background: "#F2F2F7", padding: "9px 14px", borderRadius: 999, textDecoration: "none",
                    display: "inline-flex", alignItems: "center",
                  }}>Habere Git ↗</a>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* Bağlı kaynaklar */}
      <div style={{ marginTop: 36 }}>
        <Eyebrow style={{ marginBottom: 10 }}>Bağlı Kaynaklar</Eyebrow>
        <div style={{ background: C.card, borderRadius: 16, boxShadow: shadow, padding: "16px 20px", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", gap: "10px 24px" }}>
          {SOURCE_GROUPS.map((g) => (
            <div key={g.name} style={{ fontSize: 13, lineHeight: 1.5 }}>
              <span style={{ fontWeight: 600, letterSpacing: "-0.01em" }}>{g.name}</span>
              <span style={{ color: C.sub }}> — {g.sources}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function FilterChip({ active, ink, label, onClick }) {
  return (
    <button onClick={onClick} style={{
      fontFamily: SF, fontSize: 13, fontWeight: 600, letterSpacing: "-0.01em", cursor: "pointer",
      color: active ? "#FFFFFF" : C.text,
      background: active ? ink : "#E8E8ED",
      border: "none", padding: "7px 14px", borderRadius: 999,
      transition: "background .15s, color .15s",
    }}>{label}</button>
  );
}

// ─── Pano sekmesi ────────────────────────────────────────────
function BoardTab({ board, onOpen, onMove, onAdd, dragRef }) {
  const [newTitle, setNewTitle] = useState("");
  const [overCol, setOverCol] = useState(null);
  const submit = () => { if (newTitle.trim()) { onAdd(newTitle.trim()); setNewTitle(""); } };

  return (
    <div>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 14, marginBottom: 18 }}>
        <h2 style={{ fontSize: 28, fontWeight: 700, letterSpacing: "-0.025em", margin: 0 }}>Görev Panosu</h2>
        <div style={{ display: "flex", gap: 8, flex: "1 1 320px", maxWidth: 440, justifyContent: "flex-end" }}>
          <input value={newTitle} onChange={(e) => setNewTitle(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit()}
            placeholder="Yeni fikir ekle…"
            style={{ flex: 1, background: C.card, border: `1px solid ${C.line}`, borderRadius: 999, padding: "9px 16px", color: C.text, fontSize: 14, fontFamily: SF, outline: "none", boxShadow: shadow }} />
          <button onClick={submit} style={{ fontFamily: SF, fontSize: 14, fontWeight: 600, background: C.text, color: "#FFF", border: "none", borderRadius: 999, padding: "0 18px", cursor: "pointer" }}>Ekle</button>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 290px), 1fr))", gap: 16 }}>
        {COLS.map((col) => (
          <section key={col.key}
            onDragOver={(e) => { e.preventDefault(); setOverCol(col.key); }}
            onDragLeave={() => setOverCol(null)}
            onDrop={(e) => {
              e.preventDefault(); setOverCol(null);
              const d = dragRef.current;
              if (d && d.from !== col.key) onMove(d.cardId, d.from, col.key);
              dragRef.current = null;
            }}
            style={{
              background: overCol === col.key ? "#E2E2EA" : C.panel,
              borderRadius: 18, padding: 14, minHeight: 240,
              outline: overCol === col.key ? `2px solid ${C.blue}55` : "2px solid transparent",
              transition: "background .15s, outline-color .15s",
            }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", margin: "2px 4px 12px" }}>
              <span style={{ fontSize: 14, fontWeight: 700, letterSpacing: "-0.015em" }}>{col.label}</span>
              <span style={{ fontSize: 12, fontWeight: 600, color: C.sub, background: "#FFFFFFAA", borderRadius: 999, padding: "2px 9px" }}>{board[col.key].length}</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {board[col.key].map((card) => {
                const c = CATS[card.category] || CATS.kultur;
                return (
                  <div key={card.id} draggable
                    onDragStart={() => { dragRef.current = { cardId: card.id, from: col.key }; }}
                    onClick={() => onOpen(col.key, card.id)}
                    style={{
                      background: C.card, borderRadius: 13, boxShadow: shadow,
                      borderLeft: `4px solid ${c.color}`,
                      padding: "12px 14px", cursor: "grab",
                      transition: "transform .12s ease, box-shadow .12s ease",
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.transform = "translateY(-1px)"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.transform = "translateY(0)"; }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 6, marginBottom: 7 }}>
                      <CatTag cat={card.category} small />
                      {card.notes && <span title="Not var" style={{ fontSize: 12, color: C.faint }}>✎</span>}
                    </div>
                    <div style={{ fontSize: 14.5, fontWeight: 600, letterSpacing: "-0.015em", lineHeight: 1.32 }}>{card.title}</div>
                    <div style={{ fontSize: 12, color: C.faint, marginTop: 7, fontWeight: 500 }}>
                      {card.source}{card.source && " · "}{card.addedAt}
                    </div>
                  </div>
                );
              })}
              {!board[col.key].length && (
                <div style={{ fontSize: 13, color: C.faint, textAlign: "center", padding: "30px 8px", border: `1.5px dashed ${C.line}`, borderRadius: 13 }}>
                  {col.key === "fikir" ? "Haber akışından kart gönder" : "Kartları buraya sürükle"}
                </div>
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

// ─── Kart penceresi ──────────────────────────────────────────
function CardModal({ card, colKey, onClose, onMove, onNotes, onDelete }) {
  const c = CATS[card.category] || CATS.kultur;
  return (
    <div onClick={onClose} style={{
      position: "fixed", inset: 0, background: "rgba(30,30,32,0.35)",
      backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)",
      display: "flex", alignItems: "center", justifyContent: "center", padding: 20, zIndex: 50,
    }}>
      <div onClick={(e) => e.stopPropagation()} style={{
        width: "min(560px, 100%)", maxHeight: "85vh", overflowY: "auto",
        background: C.card, borderRadius: 22, boxShadow: shadowLg, padding: "24px 26px",
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <CatTag cat={card.category} />
          <button onClick={onClose} aria-label="Kapat" style={{
            background: "#F2F2F7", border: "none", color: C.sub, fontSize: 14, fontWeight: 700,
            cursor: "pointer", width: 30, height: 30, borderRadius: 999,
          }}>✕</button>
        </div>
        <h2 style={{ fontSize: 21, fontWeight: 700, letterSpacing: "-0.022em", margin: "0 0 6px", lineHeight: 1.28 }}>{card.title}</h2>
        <div style={{ fontSize: 13, color: C.faint, marginBottom: 14, fontWeight: 500 }}>
          {card.source}{card.source && " · "}eklendi: {card.addedAt}
        </div>
        {card.summary && <p style={{ fontSize: 14.5, color: C.sub, lineHeight: 1.55, margin: "0 0 16px" }}>{card.summary}</p>}

        {card.url && (
          <a href={card.url} target="_blank" rel="noopener noreferrer" style={{
            display: "inline-block", fontSize: 14, fontWeight: 600, letterSpacing: "-0.01em",
            color: "#FFFFFF", background: C.blue, padding: "9px 18px", borderRadius: 999,
            textDecoration: "none", marginBottom: 20,
          }}>Habere Git ↗</a>
        )}

        <Eyebrow style={{ marginBottom: 7 }}>Notlar</Eyebrow>
        <textarea value={card.notes} onChange={(e) => onNotes(e.target.value)}
          placeholder="Açı, başlık fikirleri, eklenecek kaynaklar…"
          rows={5}
          style={{ width: "100%", boxSizing: "border-box", background: "#F5F5F7", border: `1px solid ${C.line}`, borderRadius: 13, padding: "11px 14px", color: C.text, fontSize: 14, fontFamily: SF, lineHeight: 1.5, outline: "none", resize: "vertical" }} />

        <Eyebrow style={{ margin: "18px 0 7px" }}>Pano</Eyebrow>
        <div style={{ display: "flex", gap: 7, flexWrap: "wrap", alignItems: "center" }}>
          {COLS.map((col) => (
            <button key={col.key} onClick={() => col.key !== colKey && onMove(col.key)} style={{
              fontFamily: SF, fontSize: 13, fontWeight: 600, letterSpacing: "-0.01em",
              cursor: col.key === colKey ? "default" : "pointer",
              background: col.key === colKey ? C.text : "#F2F2F7",
              color: col.key === colKey ? "#FFFFFF" : C.text,
              border: "none", padding: "8px 15px", borderRadius: 999, transition: "background .15s",
            }}>{col.label}</button>
          ))}
          <button onClick={onDelete} style={{
            marginLeft: "auto", fontFamily: SF, fontSize: 13, fontWeight: 600,
            cursor: "pointer", background: "#FF3B3014", color: C.red,
            border: "none", padding: "8px 15px", borderRadius: 999,
          }}>Kartı Sil</button>
        </div>
      </div>
    </div>
  );
}
