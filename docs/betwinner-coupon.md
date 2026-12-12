# Module betwinner_coupon

Fichiers : `src/lib/betwinner-coupon.ts` (module isolé, constantes en tête),
`src/lib/betwinner.functions.ts` (fonction serveur appelée par la page Coupon),
`src/test/betwinner-coupon.test.ts` (tests, HTTP simulé, aucun appel réseau réel).

Opération : `saveCoupon(legs, http, hosts?)` crée un code, puis le relit par `GetCoupon` et compare
chaque pari envoyé. `http` est `fetch` en production, une fausse fonction dans les tests.

Betwinner tourne sur le moteur 1xBet : mêmes chemins `/service-api/LiveBet/Open/...`, mêmes types de
marché. Ce qui change : l'hôte (`BETWINNER_HOSTS`), `partner: 152`, et les constantes du site
`Group: 2625`, `Country: 96`, `Currency: 27`.

## Créer un code

```ts
import { saveCoupon } from "@/lib/betwinner-coupon";

const result = await saveCoupon(
  [
    // V1 sur un match SEGA en cours (Kind 1)
    { gameId: 779089138, type: 1, param: 0, odd: 1.11, live: true, virtual: true },
    // Plus de 2,5 sur un match réel avant le coup d'envoi (Kind 3)
    { gameId: 777454014, type: 9, param: 2.5, odd: 1.88, live: false, virtual: false },
  ],
  fetch,
);
// => { success: true, code: "M2GT6", host: "betwinner.ci", verified: true, error: null }
```

Le corps envoyé à `SaveCoupon` : `{ Events: [...], Vid: 0, partner: 152, Lng: "fr", CfView: 0,
CalcSystemsMin: false, Group: 2625, Country: 96, Currency: 27, SaleBetId: 0, IsPowerBet: false,
WithLobby: false }`, chaque événement portant `Kind`, `Coef`, `Param`, `PV: null`, `PlayerId: 0`,
`InstrumentId: 0`, `Seconds: 0`, `Price: 0`, `Expired: 0`, `PlayersDuel: []`.

Aucune authentification n'est demandée pour créer le coupon.

## Relire et vérifier

`GetCoupon` exige `{ Guid, partner: 152 }`. Sans `partner`, l'API répond `ErrorCode: 1`
(« Неверный код »). Le module relit le code sur l'hôte qui l'a créé, puis sur les autres si besoin,
et renvoie `verified` :

- `true` — tous les paris sont revenus avec le même `GameId`, le même `Type` et le même `Param` ;
- `false` — la lecture a répondu, mais un pari manque, diffère, est expiré ou bloqué ;
- `null` — `GetCoupon` n'a pas pu être lu, le code n'est ni confirmé ni infirmé.

La cote n'est jamais comparée : Betwinner la réécrit au chargement (`2.736` envoyé, `2.735` rendu),
et un écart important fait échouer `GetCoupon`.

## Miroirs

`BETWINNER_HOSTS` porte l'hôte courant (`https://betwinner.ci`) ; `saveCoupon` accepte une liste
d'hôtes en dernier argument. Un hôte injoignable (réseau, HTTP non 200, corps illisible) fait passer
au suivant ; un refus du bookmaker arrête tout, un autre miroir donnerait la même réponse.

## Vérifié en réel (12 déc. 2026)

- `SaveCoupon` accepte le corps du module et répond `{"Value":"M2GT6","Id":0,"Success":true,
  "Error":"","ErrorCode":0}`.
- `GetCoupon` avec `{ Guid: "M2GT6", partner: 152 }` recharge le coupon : `Como` – `Bologna 1909`,
  `Type: 1`, `Coef: 1.11`, `Kind: 1`.
- `GetCoupon` sans `partner` répond `ErrorCode: 1`.
- Un code inconnu répond `ErrorCode: 100849`.
- Les matchs SEGA virtuels sont en jeu pour Betwinner : `Kind: 1`, même quand le flux les dit
  `nonStarted`. `Kind: 3` les recharge en « événements terminés ».
- Score exact : `Param` = domicile + extérieur / 1000 (2:1 → 2.001) ; `Param: 0` donne 0-0.

## Non vérifié

Betwinner n'est pas documenté publiquement : les en-têtes `is-srv`, `x-app-n`, `x-svc-source` et
`x-requested-with` sont ceux de la requête du site. Le format d'objet de `Value` (`Guid` / `Code` /
`Coupon`) est accepté en plus de la chaîne, au cas où un miroir réponde autrement. Le module ne place
aucun pari : il crée un code coupon, rien de plus.
