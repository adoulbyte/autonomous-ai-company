# Prospection par e-mail : ce que disent les études récentes, et ce que nous en faisons

*Synthèse établie le 28 novembre 2026, après le palier des 100 premiers e-mails.*

## 1. Ce qu'on sait en 2026 (et avec quelle fiabilité)

Presque tous les chiffres publiés viennent d'éditeurs d'outils d'envoi (Instantly, Lemlist, Belkins, Saleshandy…), mesurés sur leurs propres clients, avec des définitions différentes. **Aucune étude indépendante ne mesure spécifiquement les petits commerces et artisans.** On retient donc des ordres de grandeur et des tendances concordantes, pas des promesses.

| Constat | Ce qui est publié | Fiabilité |
|---|---|---|
| Taux de réponse moyen | 2 à 5 % selon les sources ; médiane B2B France ≈ 4,8 % ; 0,45 % si on compte les relances au dénominateur | Moyenne (définitions différentes) |
| Les petites entreprises répondent plus | 0–10 salariés : ≈ 0,72 % contre 0,22 % pour les grandes entreprises (même méthode, Belkins) | Bonne (une seule méthode, gros volume) |
| E-mails courts | 50–125 mots ≈ 8,2 % de réponses, contre 3,9 % au-delà de 200 mots | Moyenne |
| Personnalisation | Un message précis sur le prospect ≈ 2× plus de réponses qu'un modèle générique | Moyenne, mais tous les acteurs convergent |
| Les relances comptent | ≈ 58 % des réponses au 1er e-mail, ≈ 42 % aux relances | Bonne |
| Le matin, heure du destinataire | Pic de réponses entre 6 h et 10 h locales ; écart entre bon et mauvais créneau d'environ 1,5 à 2,5 points | Bonne sur l'heure, contradictoire sur le jour |
| Adresses invalides | Objectif courant < 2 % ; au-delà de 3 à 5 %, les fournisseurs (Gmail, Outlook) commencent à pénaliser | Consensus d'usage, pas une règle publiée par Google |
| Agences web : « un manque concret » + maquette gratuite | Les messages qui citent un manque vérifiable (pas de site, site non adapté au mobile…) et proposent une maquette sans engagement sont présentés comme les plus efficaces ; « 2 à 3× plus de réponses » est avancé sans données | Faible (affirmations d'éditeurs), mais cohérent avec ce que nous faisons |

## 2. Nos propres chiffres au palier 100 (28/11)

- 114 premiers e-mails, 18 relances ; 0 réponse intéressée pour l'instant (c'est normal à ce volume : on attend 1 à 3 réponses intéressées pour 100 e-mails).
- **11,4 % d'adresses invalides** : c'est le problème n°1. Elles viennent de fiches OpenStreetMap françaises anciennes (15 %), alors que les fiches Wikidata (Royaume-Uni) n'en ont que 3 %.
- 3,5 % de désinscriptions (STOP), toutes respectées immédiatement.

## 3. Ce que nous avons appliqué (28/11)

1. **Fiches trop anciennes écartées.** Une fiche OpenStreetMap ni modifiée ni vérifiée sur le terrain depuis 4 ans n'est plus contactée. La réserve de prospects déjà sélectionnés est aussi re-vérifiée avant chaque envoi. Objectif : passer sous 5 % d'adresses invalides, puis sous 2 %.
2. **Envois le matin, en semaine, à l'heure du destinataire.** Les premiers e-mails et les relances partent du lundi au vendredi entre 8 h et 13 h dans le fuseau du prospect (France, Royaume-Uni, Canada, Australie…), et plus la nuit ni le week-end. Réglage : `prospecting.send_window`.
3. **E-mails plus courts** : 60 à 110 mots au lieu de 90 à 150.
4. **Un manque concret et vérifié en ouverture.** « Pas de site référencé », ou, nouveauté, un défaut constaté sur leur site actuel (voir §4).
5. **Concentration sur l'offre actuelle** : les anciennes sources d'annonces de missions pour développeurs sont désactivées, et leurs contacts ne reçoivent plus de relance.

## 4. Nouvelle piste ajoutée : les commerces dont le site existe mais pose problème

Jusqu'ici, un commerce qui avait déjà un site recevait une offre de « supports marketing », qui est moins concrète. Désormais, son site est contrôlé automatiquement (une seule visite de la page d'accueil). Seuls trois défauts **objectivement vérifiables** sont retenus :
- le site **ne s'ouvre pas** (ni en https, ni en http) ;
- le site **n'est pas sécurisé** (pas de HTTPS : les navigateurs affichent « Non sécurisé ») ;
- le site **ne s'adapte pas au téléphone**.

S'il y en a un, on leur propose une **nouvelle version de leur site**, avec la même maquette gratuite. Le premier e-mail cite ce défaut de façon factuelle. Un site sans défaut garde l'offre marketing.

## 5. Pistes étudiées mais non retenues pour l'instant

| Piste | Pourquoi pas maintenant |
|---|---|
| Extraction de fiches Google Maps (outils type Apify) | Payant, contraire aux conditions de Google, et Google ne fournit pas les e-mails |
| Entreprises nouvellement créées (registre SIRENE) | Excellent besoin (pas encore de site), mais aucun e-mail public : pas joignables légalement par e-mail automatisé |
| Messages privés Instagram / Facebook, SMS, WhatsApp | Robots interdits par les plateformes ; SMS/WhatsApp soumis à consentement préalable |
| Relance contenant directement la maquette (image) | Prometteur d'après les retours d'agences, mais les images dans un e-mail froid augmentent le risque de spam : **à tester après le palier 300**, sur une partie des envois seulement |

## 6. Prochaines étapes

- Suivre chaque jour le taux d'adresses invalides **des nouveaux envois** (après filtre). Accélérer la montée en volume (+10/jour) seulement quand il passe sous 5 %.
- Palier 300 : premier verdict commercial (taux de réponses humaines, « oui » à la maquette, métiers et pays qui répondent). Ajuster une seule variable à la fois.
- Comparer les sources (OpenStreetMap / Wikidata) et les pays sur les adresses invalides et les réponses, et réorienter le plan géographique en conséquence.

## Sources

- Instantly — Cold Email Benchmark Report 2026 : https://instantly.ai/cold-email-benchmark-report-2026
- Belkins — B2B cold email response rates (2026) : https://belkins.io/blog/cold-email-response-rates
- Lemlist — Cold email benchmarks 2026 : https://www.lemlist.com/blog/cold-email-benchmarks
- Saleshandy — 30 millions d'e-mails analysés : https://www.saleshandy.com/blog/cold-email-statistics/
- Overloop — taux de réponse en France : https://overloop.com/fr/blog/augmenter-taux-reponse-emails
- Zeliq — longueur et structure des e-mails : https://www.zeliq.com/fr/blog/prospection-email-froid
- Smartlead — meilleure heure d'envoi : https://www.smartlead.ai/benchmarks/best-time-of-day-to-send-cold-email
- CIENCE — meilleur moment pour les réponses : https://www.cience.com/blog/best-time-to-send-cold-emails-and-get-replies
- Mailshake — taux d'adresses invalides : https://mailshake.com/blog/email-bounce-rate-benchmarks/
- Hunter — que faire au-delà de 3 % de rebonds : https://www.hunter.io/blog/reduce-bounce-rate/
- Alore — e-mails d'agences web basés sur un manque concret : https://www.alore.io/blog/web-design-cold-email
- Prospea — maquette d'une page envoyée au prospect : https://www.prospea.co/start-agency
- Scrap.io — trouver les entreprises sans site (et cadre légal) : https://scrap.io/how-to-find-businesses-without-websites
