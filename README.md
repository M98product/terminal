# M98 Terminal — Robinhood Chain

Terminal de trading non-custodial pour les tokens **Robinhood Chain** (chain ID 4663), centré sur le launchpad **Pons v2**. Site 100 % statique : pas de backend, pas de clé API, tout est lu directement sur la chaîne par JSON-RPC.

## Ce que ça fait

- **Pulse** : trois colonnes en direct — nouveaux lancements, courbes les plus avancées, tokens gradués. Chaque colonne a ses **filtres** (market cap, progression, âge, trades, volume, devise, logo, liens, favoris) et son tri ; la colonne se fige quand la souris est dessus.
- **Vue token** : market cap, progression de la courbe, bougies construites à partir des trades on-chain, trades en direct, ta position, infos et liens.
- **Achat / vente sur la courbe** depuis ton wallet (MetaMask, Rabby…) : cotation avec frais, taxe créateur et taxe anti-snipe, slippage réglable, achat rapide sur les cartes.
- **Portfolio** : le compte, c'est ton wallet. Positions, montant investi, vendu et PnL reconstruits depuis tes trades on-chain (≈ 10 derniers jours).
- **Suivi** : favoris (étoile) et wallets surveillés, avec leurs achats/ventes en direct.
- **Découvrir** : top pools de la chaîne par volume (DexPaprika, optionnel), avec recherche et filtres.
- **Barre du bas** : prix de l'ETH (lu dans le pool WETH/USDG), gas, bloc, état de la connexion.

Favoris, wallets suivis, filtres et réglages sont gardés dans le navigateur (pas de serveur, pas de compte e-mail).

## Lancer

```bash
npx serve .        # ou : python3 -m http.server 8080
```

Puis ouvre l'URL locale. Il faut du `http(s)` (pas `file://`) pour que le wallet s'injecte. Pour le mettre en ligne : GitHub Pages (Settings → Pages → branche `main`, dossier racine).

## Config

Tout est en haut de `app.js` (`CFG`) : RPC par défaut `https://rpc.mainnet.chain.robinhood.com` (public, limité en débit — mets un RPC dédié dans Réglages pour un usage sérieux), factory Pons v2, WETH, USDG, pool WETH/USDG utilisé pour le prix de l'ETH.

Adresses et signatures tirées de la doc développeur Pons (docs.ponsfamily.com → Developers).

## Limites connues — à lire avant de trader

- **Jamais testé avec de l'argent réel.** Le code a été vérifié contre une chaîne simulée, pas contre le mainnet. Commence par un montant minuscule.
- La cotation reproduit la formule décrite dans la doc Pons ; si elle s'écarte du contrat, la transaction échoue (`minTokensOut`) plutôt que de passer à un mauvais prix.
- Les lancements en ETH sont traités comme natifs (`msg.value`) quand `pairToken` vaut l'adresse zéro ou WETH.
- Pas encore d'exécution sur les tokens gradués (pools Uniswap v4 avec hook Pons) ni sur les tokens Pons v1.
- Le portfolio valorise les tokens au prix de la courbe ; pour un token gradué c'est le dernier prix avant graduation, pas le prix Uniswap.
- La fenêtre de Pulse couvre les ~3 dernières heures de lancements ; un token plus ancien s'ouvre via la recherche par adresse.

## Crédits

Graphiques : [Lightweight Charts](https://github.com/tradingview/lightweight-charts) (Apache-2.0, voir `vendor/`). Projet indépendant, non affilié à Robinhood Markets, Inc. ni à Pons Labs.
