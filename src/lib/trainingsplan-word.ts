// Fix: fix-39 — trainingsplan (trainingsopbouw) inlezen uit een Word-document
//
// Het sjabloon van de trainingsopbouw:
//   Titel "Trainingsopbouw" + regel "8 december 2026 t/m 16 juli 2027"
//   Inleiding (alinea's)
//   Kopjes 2 (bv. "Techniek: rode draad")           → aandachtsgebieden
//   Kop 2 "PERIODE 1 / <naam>" + datumregel + tekst  → aandachtsgebied "Periode 1: <naam>"
//   Kop 3 "Fase 1: <naam>" + datumregel (cursief)    → fase
//     opsomming "Doel: …", "Trainingszones: …", "Techniek…: …", "Let op: …"
//     "Voorbeeldsetjes:" + lijst                     → voorbeeldsets
// Word → HTML gaat met mammoth (pas geladen als iemand een bestand kiest);
// de rest is een pure functie op de HTML, zodat hij goed te testen is.
import {
  FASE_KLEUREN,
  type Aandachtsgebied,
  type Fase,
  type Opbouw,
  type Wedstrijd,
  type Zone,
} from '@/data/fixtures'

/** Word-bestand → HTML (koppen blijven koppen, de titel wordt h1). */
export async function wordNaarHtml(
  // In de browser een ArrayBuffer; in Node (tests) een Buffer.
  invoer: { arrayBuffer: ArrayBuffer } | { buffer: Uint8Array },
): Promise<string> {
  const mammoth = await import('mammoth')
  const uit = await mammoth.convertToHtml(
    invoer as Parameters<typeof mammoth.convertToHtml>[0],
    {
      styleMap: [
        "p[style-name='Title'] => h1:fresh",
        "p[style-name='Titel'] => h1:fresh",
      ],
    },
  )
  return uit.value
}

const MAANDEN: Record<string, number> = {
  jan: 1,
  feb: 2,
  mrt: 3,
  maa: 3,
  apr: 4,
  mei: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  okt: 10,
  nov: 11,
  dec: 12,
}
const MAAND_LANG = [
  'jan',
  'feb',
  'mrt',
  'apr',
  'mei',
  'jun',
  'jul',
  'aug',
  'sep',
  'okt',
  'nov',
  'dec',
]

const iso = (j: number, m: number, d: number) =>
  `${j}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`

/**
 * "Di 8 dec 2026 t/m zo 3 jan 2027 (4 weken)" of "di 9 mrt t/m zo 14 mrt 2027" → {van, tot}.
 * Ontbreekt het eerste jaartal, dan geldt het tweede (of het jaar ervoor als de maand later is).
 */
export function leesPeriode(
  tekst: string,
): { van: string; tot: string } | null {
  const m = tekst
    .toLowerCase()
    .match(
      /(\d{1,2})\s+([a-z]{3})[a-z]*\.?\s*(\d{4})?\s*(?:t\/m|tot en met|-|–)\s*(?:[a-z]{2,3}\.?\s+)?(\d{1,2})\s+([a-z]{3})[a-z]*\.?\s*(\d{4})?/,
    )
  if (!m) return null
  const [, d1, m1s, j1s, d2, m2s, j2s] = m
  const m1 = MAANDEN[m1s]
  const m2 = MAANDEN[m2s]
  if (!m1 || !m2) return null
  const j2 = Number(j2s ?? j1s)
  if (!j2) return null
  const j1 = j1s ? Number(j1s) : m1 > m2 ? j2 - 1 : j2
  return { van: iso(j1, m1, Number(d1)), tot: iso(j2, m2, Number(d2)) }
}

/** Zones die in een tekst genoemd worden ("aeroob 2/3", "lactaatproductie", "sprint…"). */
export function zonesUitTekst(tekst: string, zones: Zone[]): string[] {
  const t = tekst.toLowerCase()
  const gevonden = new Set<string>()
  // "aeroob 2", "aeroob 2/3", "aeroob 1 en 2", "aeroob 0-1"
  for (const m of t.matchAll(
    /aeroob\s+([0-9](?:\s*(?:\/|,|-|en|of)\s*[0-9])*)/g,
  )) {
    for (const cijfer of m[1].match(/[0-9]/g) ?? []) {
      const z = zones.find((x) => x.naam.toLowerCase() === `aeroob ${cijfer}`)
      if (z) gevonden.add(z.id)
    }
  }
  for (const z of zones) {
    const naam = z.naam.toLowerCase()
    if (!naam.startsWith('aeroob') && t.includes(naam)) gevonden.add(z.id)
  }
  // In de volgorde van de zone-lijst.
  return zones.filter((z) => gevonden.has(z.id)).map((z) => z.id)
}

const schoon = (s: string) => s.replace(/\s+/g, ' ').trim()
const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const alinea = (html: string) => `<p>${html}</p>`

/** De HTML van een element zonder het label "<strong>Doel: </strong>" aan het begin. */
function zonderLabel(li: Element): { label: string; html: string } {
  const eerste = li.firstElementChild
  if (eerste && eerste.tagName === 'STRONG' && li.firstChild === eerste) {
    const label = schoon(eerste.textContent ?? '').replace(/:$/, '')
    const kloon = li.cloneNode(true) as Element
    kloon.firstElementChild?.remove()
    return { label, html: kloon.innerHTML.trim().replace(/^:\s*/, '') }
  }
  const tekst = li.innerHTML.trim()
  const m = /^([^<:]{2,40}):\s*/.exec(li.textContent ?? '')
  return m
    ? { label: m[1].trim(), html: tekst.replace(/^[^<:]{2,40}:\s*/, '') }
    : { label: '', html: tekst }
}

/** Eerste letter een hoofdletter (labels als "Doel: herstellen …" → "Herstellen …"). */
const hoofdletter = (html: string) =>
  html.replace(
    /^(\s*)([a-zà-ÿ])/,
    (_, a: string, b: string) => a + b.toUpperCase(),
  )

export interface WordPlan {
  plan: Opbouw
  /** Periode van het hele plan (uit de regel onder de titel, of uit de fases). */
  van: string
  tot: string
  waarschuwingen: string[]
}

/** Zet de HTML van een trainingsopbouw (Word) om naar een plan. */
export function wordHtmlNaarPlan(
  html: string,
  opties: {
    zones: Zone[]
    wedstrijden: Wedstrijd[]
    nieuwId: (voorvoegsel: string) => string
  },
): WordPlan {
  const doc = new DOMParser().parseFromString(
    `<body>${html}</body>`,
    'text/html',
  )
  const elementen = [...doc.body.children]
  const waarschuwingen: string[] = []

  // Titel en periode: de eerste kop of alinea, en de eerste regel met "t/m".
  const titel =
    schoon(elementen[0]?.textContent ?? 'Trainingsplan') || 'Trainingsplan'
  let i = 1
  let planPeriode = null as ReturnType<typeof leesPeriode>
  if (elementen[1] && /t\/m/.test(elementen[1].textContent ?? '')) {
    planPeriode = leesPeriode(elementen[1].textContent ?? '')
    i = 2
  }

  // Inleiding: alles tot de eerste kop 2.
  const inleiding: string[] = []
  for (; i < elementen.length && elementen[i].tagName !== 'H2'; i++)
    inleiding.push(elementen[i].outerHTML)

  const aandachtsgebieden: Aandachtsgebied[] = []
  const fases: Fase[] = []

  // Een kop 2 is een aandachtsgebied (of een PERIODE); een kop 3 binnen een PERIODE is een fase.
  let inPeriode = false
  let huidigGebied: Aandachtsgebied | null = null
  let huidigeFase: Fase | null = null
  let setsVolgen = false
  const extraBijDoel: string[] = []

  const sluitFase = () => {
    if (!huidigeFase) return
    if (extraBijDoel.length)
      huidigeFase.doel = [huidigeFase.doel, ...extraBijDoel]
        .filter(Boolean)
        .join('')
    extraBijDoel.length = 0
    fases.push(huidigeFase)
    huidigeFase = null
  }

  for (; i < elementen.length; i++) {
    const el = elementen[i]
    const tekst = schoon(el.textContent ?? '')

    if (el.tagName === 'H2') {
      sluitFase()
      // "PERIODE 1<br>Vasthouden …" → "Periode 1: Vasthouden …"
      const periode = /^periode\s*(\d+)\s*(.*)$/i.exec(tekst)
      inPeriode = !!periode
      huidigGebied = {
        id: opties.nieuwId('ag'),
        titel: periode
          ? `Periode ${periode[1]}${periode[2] ? `: ${periode[2]}` : ''}`
          : tekst.replace(/:$/, ''),
        tekst: '',
      }
      aandachtsgebieden.push(huidigGebied)
      continue
    }

    if (
      el.tagName === 'H3' &&
      (inPeriode || /^(fase|tussenfase|slotfase)\b/i.test(tekst))
    ) {
      sluitFase()
      // De datumregel staat direct onder de kop.
      const volgende = elementen[i + 1]
      const periode = volgende ? leesPeriode(volgende.textContent ?? '') : null
      if (periode) i++
      else
        waarschuwingen.push(
          `Geen datums gevonden bij "${tekst}"; vul ze zelf in.`,
        )
      huidigeFase = {
        id: opties.nieuwId('f'),
        naam: tekst.replace(/^fase\s*\d+\s*:\s*/i, '') || tekst,
        van: periode?.van ?? '',
        tot: periode?.tot ?? '',
        kleur: FASE_KLEUREN[fases.length % FASE_KLEUREN.length].waarde,
        doel: '',
        zones: [],
        zonesToelichting: '',
        techniek: '',
        letOp: '',
        sets: [],
      }
      setsVolgen = false
      continue
    }

    if (huidigeFase) {
      const fase: Fase = huidigeFase
      if (/^voorbeeld/i.test(tekst) && el.tagName === 'P') {
        setsVolgen = true
        continue
      }
      if ((el.tagName === 'UL' || el.tagName === 'OL') && setsVolgen) {
        // Voorbeeldsets: de binnenste lijstitems (Word maakt er soms ul > li > ol van).
        const items = [...el.querySelectorAll('li')].filter(
          (li) => !li.querySelector('li'),
        )
        fase.sets.push(...items.map((li) => alinea(li.innerHTML.trim())))
        setsVolgen = false
        continue
      }
      if (el.tagName === 'UL' || el.tagName === 'OL') {
        for (const li of el.querySelectorAll(':scope > li')) {
          const { label, html: inhoud } = zonderLabel(li)
          const l = label.toLowerCase()
          const tekstInhoud = schoon(li.textContent ?? '')
          if (l === 'doel') fase.doel = alinea(hoofdletter(inhoud))
          else if (l.startsWith('trainingszone')) {
            fase.zonesToelichting = hoofdletter(
              schoon(tekstInhoud.replace(/^[^:]*:\s*/, '')),
            )
            fase.zones = zonesUitTekst(fase.zonesToelichting, opties.zones)
          } else if (l.startsWith('techniek') || l.startsWith('keerpunt')) {
            fase.techniek += alinea(
              l === 'techniek'
                ? hoofdletter(inhoud)
                : `<strong>${esc(label)}:</strong> ${inhoud}`,
            )
          } else if (l === 'let op') fase.letOp += alinea(hoofdletter(inhoud))
          else if (label)
            fase.letOp += alinea(`<strong>${esc(label)}:</strong> ${inhoud}`)
          else extraBijDoel.push(alinea(li.innerHTML.trim()))
        }
        continue
      }
      // Losse alinea's in een fase horen bij het doel.
      if (tekst)
        extraBijDoel.push(
          el.tagName === 'P' ? el.outerHTML : alinea(el.innerHTML),
        )
      continue
    }

    if (huidigGebied) {
      // Kop 3 buiten een periode blijft een tussenkop in het aandachtsgebied.
      huidigGebied.tekst += el.outerHTML
      continue
    }
    inleiding.push(el.outerHTML)
  }
  sluitFase()

  // Lege periode-blokken zonder tekst (alleen koppen) niet bewaren.
  const gebieden = aandachtsgebieden.filter(
    (a) => a.tekst.trim() || !/^Periode \d/.test(a.titel),
  )
  if (!fases.length)
    waarschuwingen.push(
      'Geen fases gevonden (koppen "Fase 1: …" met een datumregel eronder).',
    )

  const datums = fases
    .flatMap((f) => [f.van, f.tot])
    .filter(Boolean)
    .sort()
  const van = planPeriode?.van ?? datums[0] ?? ''
  const tot = planPeriode?.tot ?? datums[datums.length - 1] ?? ''

  // Doelwedstrijd: de wedstrijd die het dichtst bij het einde van het plan ligt (binnen een week).
  const doel = tot
    ? opties.wedstrijden
        .filter((w) => w.datum >= van && w.datum <= verschuif(tot, 7))
        .sort(
          (a, b) =>
            Math.abs(dagen(a.datum, tot)) - Math.abs(dagen(b.datum, tot)),
        )[0]
    : undefined

  const periodeNaam =
    van && tot ? `${maandJaar(van)} – ${maandJaar(tot)}` : titel
  return {
    plan: {
      id: opties.nieuwId('o'),
      naam: doel ? `${periodeNaam} · naar ${doel.naam}` : periodeNaam,
      inleiding: inleiding.join(''),
      doelWedstrijdId: doel?.id ?? null,
      aandachtsgebieden: gebieden,
      fases,
    },
    van,
    tot,
    waarschuwingen,
  }
}

function maandJaar(datum: string) {
  const [j, m] = datum.split('-').map(Number)
  const naam = MAAND_LANG[m - 1]
  return `${naam[0].toUpperCase()}${naam.slice(1)} ${j}`
}
function dagen(a: string, b: string) {
  return (Date.parse(a) - Date.parse(b)) / 86_400_000
}
function verschuif(datum: string, n: number) {
  return new Date(Date.parse(datum) + n * 86_400_000).toISOString().slice(0, 10)
}
