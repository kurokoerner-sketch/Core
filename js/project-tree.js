// =========================
// PROJECT-TREE.JS  (v5 — rotierende Deko-Varianten je Grafik-Set)
// Verantwortlich NUR für:
//   - PNG-Baumvariante je Projekt zuweisen → getOrAssignTreeVariant(project)
//   - Großen Detailbaum rendern → updateDetailTreeElements(project)
//     (PNG-Baum in #proj-detail-tree, dieselbe Variante wie im Projektwald,
//     plus Haupt-/Extra-Aufgaben-Deko)
//
// Das tatsächliche Grafik-Set (Cozy/Forest/…) kommt aus
// getActiveProjectWald() (js/theme-engine.js: BRANDING_THEMES[x].projects,
// gesteuert über ct.projectWald.theme) — diese Datei kennt keine festen
// Theme-Namen oder -Pfade mehr.
//
// Schnittstelle nach außen:
//   getOrAssignTreeVariant(project)    → 1..TREE_PNG_COUNT (Speicherbereich,
//                                         unabhängig vom aktiven Set)
//   updateDetailTreeElements(project)
// =========================

// =========================
// HILFSFUNKTIONEN
// =========================
function seededRand(seed) {
  let s = seed;
  return function() {
    s = (s * 1664525 + 1013904223) & 0xffffffff;
    return (s >>> 0) / 0xffffffff;
  };
}

function idToSeed(id) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (Math.imul(31, h) + id.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function escapeXml(s) {
  return (s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// =========================
// BAUM-VARIANTE (PNG)
// Jedes Projekt bekommt bei der ersten Anzeige dauerhaft eine von
// TREE_PNG_COUNT Baumvarianten zugewiesen und in project.treeVariant
// gespeichert — einmalig ausgewürfelt, nie neu. TREE_PNG_COUNT (5) ist der
// Speicherbereich für das Set mit den meisten Bäumen (aktuell Cozy) und
// bleibt für Cozy 1:1 die Anzeigenummer — hier wird nichts umgerechnet,
// project.treeVariant IST bereits die Cozy-Baumnummer.
//
// Ein Set mit WENIGER Bäumen als Cozy (Forest: 3) bekommt stattdessen eine
// EIGENE, nicht gespeicherte, bei jedem Rendern neu berechnete Verteilung
// aus Projekt-ID + Set-ID (siehe resolveTreeDisplayNumber() unten) — pro
// Projekt stabil, gleichmäßig über treeCount verteilt, unabhängig vom
// gespeicherten Cozy-Wert (der bleibt dadurch beim Hin-/Herwechseln der
// Sets unverändert erhalten). Eine einfache `((variant-1)%treeCount)+1`-
// Umrechnung würde 5 Werte ungleich auf 3 Bäume abbilden (ein Baum bekäme
// nur die Hälfte der Häufigkeit der anderen beiden) — deshalb der eigene
// Hash statt Modulo.
// =========================
const TREE_PNG_COUNT = 5;

function getOrAssignTreeVariant(project) {
  if (project.treeVariant >= 1 && project.treeVariant <= TREE_PNG_COUNT) return project.treeVariant;
  const rng = seededRand(idToSeed(project.id) + 911);
  project.treeVariant = Math.floor(rng() * TREE_PNG_COUNT) + 1;
  if (typeof saveProjects === 'function') saveProjects();
  return project.treeVariant;
}

// Liefert die tatsächlich anzuzeigende Baumnummer für das aktive Grafik-Set
// — von forest.js (buildForestTree()) und updateDetailTreeElements() unten
// gemeinsam genutzt, damit beide garantiert denselben Baum zeigen. project
// muss bereits project.treeVariant gesetzt haben (getOrAssignTreeVariant()
// vorher aufgerufen).
function resolveTreeDisplayNumber(project, graphics) {
  if (graphics.treeCount === TREE_PNG_COUNT) return project.treeVariant;
  return (idToSeed(project.id + ':' + graphics.setId) % graphics.treeCount) + 1;
}

// =========================
// HAUPT-/EXTRA-AUFGABEN-DEKO (Detailbaum)
// Positionen (in % der Bildfläche) innerhalb einer Ellipse, an denen die
// Deko-Bilder des aktiven Grafik-Sets für erledigte Kern- bzw.
// Extraaufgaben "sitzen" (Cozy: Äpfel in der Krone / Blüten in der Krone;
// Forest: Feen in der Krone / Pilzwesen am Stammfuß; Space: Landmassen auf
// dem Planeten / Lights auf dem Planeten — siehe
// BRANDING_THEMES[x].projects.mainDecor/.extraDecor in js/theme-engine.js,
// jeweils mit eigener Ellipse). Rein dekorativ — die eigentliche
// Aufgabenliste (Klicken, Abhaken, Details) läuft weiterhin über die
// Äste-Kacheln (#proj-detail-tiles, renderDetailTiles() in forest.js).
// Reicht die Anzahl erledigter Aufgaben über die Slotzahl hinaus, wird
// gedeckelt (Deko, kein 1:1-Protokoll).
//
// Positionen werden nicht fest vorgegeben, sondern innerhalb der
// übergebenen Ellipse zufällig gestreut. Seed = Projekt-ID + fester Salt,
// damit die Streuung pro Projekt stabil bleibt (kein Neu-Würfeln bei jedem
// Re-Render) und Haupt- bzw. Extra-Deko jeweils ihr eigenes, unabhängiges
// Muster bekommen.
// =========================
const DECOR_MAX = 8;

function generateCanopySlots(project, saltOffset, count, ellipse) {
  const rng = seededRand(idToSeed(project.id) + saltOffset);
  const { cx, cy, rx, ry } = ellipse;
  const slots = [];
  for (let i = 0; i < count; i++) {
    const angle = rng() * Math.PI * 2;
    const r     = Math.sqrt(rng()) * 0.85; // gleichverteilt in der Fläche, mit Rand zur Kronenkante
    slots.push({ x: cx + Math.cos(angle) * rx * r, y: cy + Math.sin(angle) * ry * r });
  }
  return slots;
}

// Grafik-Sets mit mehreren Deko-Varianten (aktuell Space: 4 Land-/3 Light-
// Grafiken) sollen diese abwechslungsreich/rotierend statt immer in
// derselben Variante zuweisen — und zwar EINMALIG pro Aufgabe, dauerhaft
// gespeichert (task.decorVariant), nie bei jedem Rendern neu ausgewürfelt.
// project.decorRotation führt dafür je einen fortlaufenden Zähler für
// Haupt- ("main") und Nebenaufgaben ("extra"), komplett unabhängig
// voneinander — neue Aufgaben bekommen die jeweils nächste Variante in
// Reihenfolge (mod Variantenzahl), bereits zugewiesene Aufgaben bleiben
// unangetastet, auch wenn andere Aufgaben hinzukommen/wegfallen oder das
// Grafik-Set gewechselt wird. Sets mit nur einer Variante (Cozy/Forest)
// liefern immer 0 — unverändertes Verhalten. Das zweite `% variantCount`
// auf dem bereits gespeicherten Wert schützt zusätzlich davor, dass ein
// späteres Set mit WENIGER Varianten einen ungültigen Index zurückgibt.
function getOrAssignDecorVariant(project, task, variantCount) {
  if (!task || variantCount <= 1) return 0;
  if (typeof task.decorVariant !== 'number') {
    if (!project.decorRotation) project.decorRotation = { main: 0, extra: 0 };
    const key = task.isExtra ? 'extra' : 'main';
    task.decorVariant = project.decorRotation[key] % variantCount;
    project.decorRotation[key]++;
    if (typeof saveProjects === 'function') saveProjects();
  }
  return task.decorVariant % variantCount;
}

// =========================
// DETAILBAUM (PNG + Deko) AKTUALISIEREN
// =========================
function updateDetailTreeElements(p) {
  const treeContainer = document.getElementById('proj-detail-tree');
  if (!treeContainer) return;

  const graphics    = getActiveProjectWald(theme);
  getOrAssignTreeVariant(p);
  const displayNum  = resolveTreeDisplayNumber(p, graphics);
  const season      = p.archived ? graphics.doneSuffix : '';
  const primarySrc  = `${graphics.treePrefix}${displayNum}${season}.png`;
  const fallbackSrc = `${graphics.treePrefix}1${season}.png`;

  const allTasks   = [...(p.tasks || []), ...(p.subprojects || []).flatMap(sp => sp.tasks || [])];
  const coreDone   = allTasks.filter(t => t.done && !t.isExtra).slice(0, DECOR_MAX);
  const extraDone  = allTasks.filter(t => t.done &&  t.isExtra).slice(0, DECOR_MAX);

  const decor = [
    ...generateCanopySlots(p, 401, coreDone.length, graphics.mainDecor.ellipse).map((s, i) => ({
      ...s, cls: graphics.mainDecor.cls, alt: graphics.mainDecor.alt,
      src: graphics.mainDecor.variants[getOrAssignDecorVariant(p, coreDone[i], graphics.mainDecor.variants.length)],
    })),
    ...generateCanopySlots(p, 907, extraDone.length, graphics.extraDecor.ellipse).map((s, i) => ({
      ...s, cls: graphics.extraDecor.cls, alt: graphics.extraDecor.alt,
      src: graphics.extraDecor.variants[getOrAssignDecorVariant(p, extraDone[i], graphics.extraDecor.variants.length)],
    })),
  ].map((s, i) => `<img class="pdt-tree-decor-item ${s.cls}" src="${s.src}" alt="${s.alt}" draggable="false" style="left:${s.x}%;top:${s.y}%;animation-delay:${(i % 5) * 0.4}s;" />`).join('');

  treeContainer.innerHTML = `
    <div class="pdt-tree-wrap">
      <img class="pdt-tree-img" src="${primarySrc}" alt="${escapeXml(p.name)}" draggable="false"
           onerror="if(!this.src.endsWith('${fallbackSrc}')) this.src='${fallbackSrc}';" />
      <div class="pdt-tree-decor">${decor}</div>
    </div>
  `;
  // Fortschritt (Prozent/Balken/Zähler) wird NICHT hier geschrieben — alleinige
  // Quelle ist renderProjectDetail() in forest.js via getProjectStats(), damit es
  // nur einen Berechnungsweg gibt und Zahlen nie auseinanderlaufen können.
}
