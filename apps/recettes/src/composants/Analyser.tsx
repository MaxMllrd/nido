import { useEffect, useRef, useState } from 'react'
import { CONSIGNE, lireRecette, message, type Recette, type Source } from '../lib/recette'
import { demander, idSource, libelle, type SourceIa } from '../lib/ia'
import { lireLien, telechargerImages, telechargerVideo, trouverLien } from '../lib/lecture'
import { imagesDeLaVideo, imagesDesPhotos, photoDeBitmap, photoDeLaVideo, type Image } from '../lib/images'
import { enregistrerFiche, SUJET, tableAbsente, type Fiche } from '../lib/fiches'
import { apresEcriture } from '../lib/serveur'
import { FicheRecette } from './FicheRecette'
import type { PontCourses } from './VersCourses'

type Etape = 'lecture' | 'images' | 'ia' | 'enregistrement'
const ETAPES: { id: Etape; nom: string }[] = [
  { id: 'lecture', nom: 'Lecture du lien' },
  { id: 'images', nom: 'Images' },
  { id: 'ia', nom: "L'IA écrit la recette" },
  { id: 'enregistrement', nom: 'Enregistrement' },
]

type Props = { sources: SourceIa[] | undefined; erreurSources: unknown; depart: { lien: string; texte: string }; pont: PontCourses }

export function Analyser({ sources, erreurSources, depart, pont }: Props) {
  const [lien, setLien] = useState(depart.lien)
  const [texte, setTexte] = useState(depart.texte)
  const [plus, setPlus] = useState(!!depart.texte)
  const [choix, setChoix] = useState('')
  const [etape, setEtape] = useState<Etape | null>(null)
  const [erreur, setErreur] = useState('')
  const [alertes, setAlertes] = useState<string[]>([])
  const [resultat, setResultat] = useState<{ recette: Recette; source: Source; photo: string | null; fiche: Fiche | null } | null>(null)
  const lance = useRef(false)

  const source = sources?.find((s) => idSource(s) === choix) ?? sources?.[0]
  const lienValide = trouverLien(lien)

  const analyser = async () => {
    if (!source || !lienValide) return
    setErreur('')
    setAlertes([])
    setResultat(null)
    const notes: string[] = []
    try {
      setEtape('lecture')
      let src: Source
      let aVideo = false
      let nbImages = 0
      try {
        const lu = await lireLien(lienValide)
        notes.push(...lu.alertes)
        aVideo = !!lu.video
        nbImages = lu.images ?? 0
        const { alertes: _a, video: _v, images: _i, photos: _p, musique: _m, id: _id, ...propre } = lu
        src = { ...propre, texteAjoute: texte.trim() || undefined }
      } catch (e) {
        if (!texte.trim()) throw e
        notes.push(`${(e as Error).message} On continue avec le texte collé.`)
        src = { lien: lienValide, texteAjoute: texte.trim() }
      }
      // La vidéo elle-même : quelques images pour l'IA (ingrédients montrés, textes à l'écran), et la photo du plat.
      // Ou les photos (carrousel TikTok, photo de la recette d'un site, image d'un Reel, miniature d'un Short).
      let video: Blob | null = null
      let images: Image[] = []
      let photos: ImageBitmap[] = []
      if (aVideo) {
        setEtape('images')
        try {
          video = await telechargerVideo(src.lien)
          images = await imagesDeLaVideo(video)
        } catch (e) {
          notes.push(`Images de la vidéo indisponibles (${(e as Error).message}) : l'IA lit seulement le texte.`)
        }
      } else if (nbImages) {
        setEtape('images')
        try {
          ;({ images, bitmaps: photos } = await imagesDesPhotos(await telechargerImages(src.lien)))
        } catch (e) {
          notes.push(`Photos indisponibles (${(e as Error).message}) : l'IA lit seulement le texte.`)
        }
      }
      if (!src.description && !src.transcription && !src.texteAjoute && !images.length) {
        throw new Error("Rien à lire pour ce lien : ni description ni sous-titres. Ouvre « Ajouter du texte » et colle la recette (souvent dans le commentaire épinglé).")
      }
      setAlertes([...notes])

      setEtape('ia')
      const reponse = await demander(source, CONSIGNE, message(src, images.length), images.map((i) => i.donnees))
      if (images.length && !reponse.avecImages) notes.push("Ton IA ne lit pas les images : la recette vient du texte seul, sans photo.")
      const recette = lireRecette(reponse.texte)
      const choisie = reponse.avecImages && recette.image ? images[recette.image - 1] : undefined
      const photo = !choisie ? null
        : video ? await photoDeLaVideo(video, choisie.temps).catch(() => null)
        : photos[choisie.temps] ? photoDeBitmap(photos[choisie.temps]) : null
      photos.forEach((b) => b.close())

      setEtape('enregistrement')
      let fiche: Fiche | null = null
      try {
        fiche = await apresEcriture(() => enregistrerFiche(recette, src, photo), SUJET)
      } catch (e) {
        notes.push(
          (e as { code?: string }).code === '23514'
            ? "« Mes recettes » ne garde pas encore les recettes de cette source (mise à jour du serveur en attente) : tu peux télécharger le PDF."
            : tableAbsente(e)
            ? "« Mes recettes » n'est pas encore prêt sur le serveur : la recette n'est pas gardée, mais tu peux télécharger le PDF."
            : `Recette non enregistrée : ${(e as { message?: string }).message ?? 'erreur inconnue'}`,
        )
      }
      setAlertes(notes)
      setResultat({ recette, source: src, photo, fiche })
    } catch (e) {
      setErreur((e as Error).message)
    } finally {
      setEtape(null)
    }
  }

  // Lien reçu dans l'adresse (?url=…, raccourci iOS ou partage) : on lance tout seul une fois l'IA connue.
  useEffect(() => {
    if (!lance.current && depart.lien && sources?.length) {
      lance.current = true
      void analyser()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sources])

  const coller = async () => {
    try {
      const t = await navigator.clipboard.readText()
      setLien(trouverLien(t) ?? t)
    } catch {
      /* presse-papiers refusé : la personne collera à la main */
    }
  }

  const iaAbsente = sources !== undefined && sources.length === 0
  return (
    <div className="analyser">
      <section className="carte-saisie">
        <h1>Une vidéo ou une page → une recette</h1>
        <p className="discret">
          Colle le lien d'un TikTok, d'un Short YouTube, d'un Reel Instagram ou d'une page de recette (bouton{' '}
          <b>Partager › Copier le lien</b>). L'IA lit la description et ce qui est dit et montré, puis écrit la recette :
          les ingrédients, les étapes et une photo du plat.
        </p>
        <div className="ligne">
          <input
            type="url"
            inputMode="url"
            placeholder="https://vm.tiktok.com/… ou une page de recette"
            value={lien}
            onChange={(e) => setLien(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void analyser()}
            aria-label="Lien de la recette"
          />
          {'clipboard' in navigator && 'readText' in navigator.clipboard && (
            <button onClick={coller} title="Coller le lien copié">📋 Coller</button>
          )}
        </div>
        {lien && !lienValide && <p className="erreur">Ce n'est pas un lien utilisable (il doit commencer par https://).</p>}

        <button className="lien" onClick={() => setPlus((p) => !p)}>
          {plus ? '▾' : '▸'} Ajouter du texte (recette du commentaire épinglé, vidéo sans paroles…)
        </button>
        {plus && (
          <textarea
            rows={4}
            value={texte}
            onChange={(e) => setTexte(e.target.value)}
            placeholder="Colle ici tout texte utile : la recette écrite dans les commentaires, les quantités…"
          />
        )}

        <div className="ligne entre enroule">
          {sources && sources.length > 1 ? (
            <label className="ligne petit">
              IA :
              <select value={source ? idSource(source) : ''} onChange={(e) => setChoix(e.target.value)}>
                {sources.map((s) => (
                  <option key={idSource(s)} value={idSource(s)}>{libelle(s)}</option>
                ))}
              </select>
            </label>
          ) : (
            <span className="discret">{source ? `IA : ${libelle(source)}` : sources === undefined && !erreurSources ? 'Recherche de ton IA…' : ''}</span>
          )}
          <button className="principal" disabled={!source || !lienValide || etape !== null} onClick={() => void analyser()}>
            {etape ? 'Analyse…' : '✨ Obtenir la recette'}
          </button>
        </div>
        {iaAbsente && (
          <p className="alerte">
            Aucune IA n'est configurée. Ajoute une clé Gemini gratuite dans{' '}
            <a href="/#ia-cles">Nido › IA › Clés API</a>, ou une IA locale dans <a href="/#ia">Nido › IA</a>.
          </p>
        )}
        {!!erreurSources && <p className="erreur">Impossible de lire tes réglages d'IA. Vérifie ta connexion.</p>}
      </section>

      {etape && (
        <ol className="progression" aria-live="polite">
          {ETAPES.map((e, k) => {
            const i = ETAPES.findIndex((x) => x.id === etape)
            return (
              <li key={e.id} className={k < i ? 'fait' : k === i ? 'actif' : ''}>
                {k < i ? '✓' : k === i ? <span className="rond" /> : '○'} {e.nom}
              </li>
            )
          })}
        </ol>
      )}
      {erreur && <p className="erreur bloc">{erreur}</p>}
      {alertes.map((a, k) => (
        <p key={k} className="alerte">{a}</p>
      ))}
      {resultat && (
        <FicheRecette
          key={resultat.fiche?.id ?? resultat.source.lien}
          recette={resultat.recette}
          source={resultat.source}
          ficheId={resultat.fiche?.id ?? null}
          photo={resultat.photo}
          pont={pont}
          documentId={resultat.fiche?.document_id ?? null}
        />
      )}
    </div>
  )
}
