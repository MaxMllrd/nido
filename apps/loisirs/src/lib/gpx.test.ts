import { describe, expect, it } from 'vitest'
import { lireGpx, nomFichier, versGpx } from './gpx'

describe('gpx', () => {
  it('aller-retour : export puis import', () => {
    const gpx = versGpx({ nom: 'Boucle <Vercors> & co', notes: 'Pause "café"', points: [[5.5, 45.1], [5.6, 45.2]], trace: [[5.5, 45.1, 300], [5.55, 45.15], [5.6, 45.2, 410.5]] })
    expect(gpx).toContain('<name>Boucle &lt;Vercors&gt; &amp; co</name>')
    expect(gpx).toContain('<rtept lat="45.100000" lon="5.500000" />')
    expect(gpx).toContain('<ele>410.5</ele>')
    const b = lireGpx(gpx)
    expect(b.nom).toBe('Boucle <Vercors> & co')
    expect(b.trace).toEqual([[5.5, 45.1, 300], [5.55, 45.15], [5.6, 45.2, 410.5]])
    expect(b.points).toEqual([[5.5, 45.1], [5.6, 45.2]])
  })
  it('lit une route seule (rtept) et ignore les points invalides', () => {
    const b = lireGpx(`<gpx><rte><name><![CDATA[Ma route]]></name><rtept lon='1' lat='2'></rtept><rtept lat="95" lon="1"/><rtept lat="3" lon="4"/></rte></gpx>`)
    expect(b.nom).toBe('Ma route')
    expect(b.trace).toEqual([[1, 2], [4, 3]])
  })
  it('refuse un fichier sans tracé', () => {
    expect(() => lireGpx('<gpx></gpx>')).toThrow(/Aucun tracé/)
  })
  it('nom de fichier sûr', () => {
    expect(nomFichier('Boucle du Vercors · 120 km')).toBe('boucle-du-vercors-120-km.gpx')
    expect(nomFichier('../../')).toBe('balade.gpx')
  })
})
