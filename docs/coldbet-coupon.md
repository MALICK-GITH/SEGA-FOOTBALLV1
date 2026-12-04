# Module coldbet_coupon

Fichiers : `src/lib/coldbet-coupon.ts` (module isolé, configuration centralisée en tête de fichier),
`src/lib/coldbet.functions.ts` (fonction serveur appelée par la page Coupon),
`src/test/coldbet-coupon.test.ts` (tests, HTTP simulé, aucun appel réseau réel).

Opérations : `createCode(legs, http)` et `verifyCode(code, expected, http)`.
`http` est `fetch` en production, une fausse fonction dans les tests.

## Exemple : deux jambes

```ts
import { createCode, encodeScore } from "@/lib/coldbet-coupon";

const result = await createCode(
  [
    // 1X2 « 1 » sur un match SEGA (virtuel => Kind 1)
    { gameId: 776433457, type: 1, param: 0, storedOdd: 2.6, sport: "virtual", live: false },
    // Score exact 2:1 sur un autre match virtuel
    { gameId: 776433458, type: 731, param: encodeScore(2, 1), storedOdd: 8.55, sport: "virtual", live: true },
  ],
  fetch,
);
// => { success, code: "QFNJA", host: "coldbet1f.com", verified: true,
//      price_source: "stored", warnings: [...], error: null }
```

## Valeurs vérifiées / non vérifiables (3 déc. 2026)

- Vérifié en réel : flux `Get1x2_VZip` (sports=85) répond ; `SaveCoupon` renvoie `Value` = chaîne (ex. `MUKJA`) ;
  `GetCoupon` renvoie `Value.Events` ; les matchs SEGA (sport 276, identifiants du flux 1xBet) sont acceptés.
- Le flux Coldbet sports=85 ne contient pas les matchs SEGA : la cote live manque, la cote stockée est utilisée avec avertissement.
- Non vérifiable : le texte exact de l'erreur « Price changed » chez Coldbet (détection par motif, une seule relance),
  la règle Kind 3 du football réel avant match (aucun match réel testé), le format objet de `Value` (Guid/Code/Coupon).
