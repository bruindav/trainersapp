// Fix: fix-39 — trainingsplan inlezen uit het Word-document dec 2026 – jul 2027
import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { STANDAARD_ZONES, type Wedstrijd } from '@/data/fixtures'

import {
  leesPeriode,
  wordHtmlNaarPlan,
  wordNaarHtml,
  zonesUitTekst,
} from './trainingsplan-word'

const CARDIFF: Wedstrijd = {
  id: 'w-cardiff',
  naam: 'EuroGames Cardiff',
  datum: '2027-07-14',
  einddatum: '2027-07-17',
  plaats: 'Cardiff',
  baan: '50',
  onderVoorbehoud: false,
  doel: '',
  notitie: '',
} as unknown as Wedstrijd

let teller = 0
const opties = {
  zones: STANDAARD_ZONES,
  wedstrijden: [CARDIFF],
  nieuwId: (v: string) => `${v}${++teller}`,
}

describe('trainingsplan uit Word', () => {
  it('leest periodes, ook zonder eerste jaartal of over de jaarwisseling', () => {
    expect(leesPeriode('Di 8 dec 2026 t/m zo 3 jan 2027 (4 weken)')).toEqual({
      van: '2026-12-08',
      tot: '2027-01-03',
    })
    expect(leesPeriode('Di 9 mrt t/m zo 14 mrt 2027 (1 week)')).toEqual({
      van: '2027-03-09',
      tot: '2027-03-14',
    })
    expect(leesPeriode('8 december 2026 t/m 16 juli 2027')).toEqual({
      van: '2026-12-08',
      tot: '2027-07-16',
    })
    expect(leesPeriode('geen datum')).toBeNull()
  })

  it('herkent zones in de toelichting', () => {
    expect(
      zonesUitTekst(
        'overwegend aeroob 0/1, met korte sprint- en lactaattolerantiepieken',
        STANDAARD_ZONES,
      ),
    ).toEqual(['a0', 'a1', 'lt', 'sp'])
  })

  it('zet het document om naar een plan met aandachtsgebieden en fases', async () => {
    const html = await wordNaarHtml({
      buffer: readFileSync(
        'tests/fixtures/trainingsopbouw-dec2026-jul2027.docx',
      ),
    })
    const { plan, van, tot, waarschuwingen } = wordHtmlNaarPlan(html, opties)

    expect(waarschuwingen).toEqual([])
    expect([van, tot]).toEqual(['2026-12-08', '2027-07-16'])
    expect(plan.naam).toBe('Dec 2026 – Jul 2027 · naar EuroGames Cardiff')
    expect(plan.doelWedstrijdId).toBe('w-cardiff')
    expect(plan.inleiding).toMatch(/^<p>Dit schema sluit aan op de opbouw/)

    expect(plan.aandachtsgebieden.map((a) => a.titel)).toEqual([
      'Overzicht van het seizoen naar juli 2027',
      'Vasthouden en doorbouwen: hoe?',
      'Techniek: rode draad',
      'Referentie: trainingszones',
      'Opbouw in afstand, intensiteit en 100%-gevoel',
      'Periode 1: Vasthouden en doorbouwen richting de interne wedstrijd',
      'Periode 2: Doorbouwen richting de hoofdpiek: 15 en 16 juli',
    ])
    expect(plan.aandachtsgebieden[2].tekst).toContain(
      '<h3>Voorstel differentiëren naar niveau</h3>',
    )

    expect(plan.fases.map((f) => [f.naam, f.van, f.tot])).toEqual([
      [
        'Herstel en vasthouden (rond de feestdagen)',
        '2026-12-08',
        '2027-01-03',
      ],
      ['Aerobe doorbouw en kracht', '2027-01-05', '2027-02-07'],
      ['Snelheid en wedstrijdtempo richting maart', '2027-02-09', '2027-03-07'],
      ['Mini-taper en interne wedstrijd', '2027-03-09', '2027-03-14'],
      ['Tussenfase: Herstel en evaluatie', '2027-03-16', '2027-03-28'],
      ['Tweede opbouwblok: volume en vermogen', '2027-03-30', '2027-05-09'],
      ['Wedstrijdspecifieke snelheid', '2027-05-11', '2027-06-13'],
      ['Scherpte en racevoorbereiding', '2027-06-15', '2027-07-04'],
      ['Taper: wedstrijdklaar voor 15 en 16 juli', '2027-07-06', '2027-07-11'],
      [
        'Slotfase: reizen, activatie op het droge en wedstrijd',
        '2027-07-12',
        '2027-07-16',
      ],
    ])

    const f1 = plan.fases[0]
    expect(f1.doel).toMatch(/^<p>Herstellen na Frankfurt/)
    expect(f1.zones).toEqual(['a1', 'a2', 'a3', 'sp'])
    expect(f1.techniek).toMatch(/^<p>Thema borstcrawl en rugslag/)
    expect(f1.sets).toHaveLength(4)
    expect(f1.sets[0]).toBe(
      '<p>4 x 200m / 70-75% / borstcrawl en rugslag afwisselend / rust 20 sec / slagen tellen per baan (slaglengte)</p>',
    )
    expect(plan.fases[1].letOp).toMatch(/^<p>Testmoment in week 1/)
    expect(plan.fases[2].techniek).toMatch(
      /<strong>Techniek, keerpunten &amp; starts:<\/strong> starts met fluitsignaal/,
    )

    const slot = plan.fases[9]
    expect(slot.sets).toHaveLength(6)
    expect(slot.doel).toMatch(/Fris blijven/)
    expect(slot.letOp).toMatch(/<strong>Activatie op het droge:<\/strong>/)
  })
})
