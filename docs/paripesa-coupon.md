# Module paripesa_coupon

Fichiers : `src/lib/paripesa-coupon.ts` (module isolé, constantes en tête),
`src/lib/paripesa.functions.ts` (fonction serveur appelée par la page Coupon),
`src/test/paripesa-coupon.test.ts` (tests, HTTP simulé, aucun appel réseau réel).

Opérations : `saveParipesaCoupon(legs, http, hosts?)` crée un code **et le relit**,
`verifyCode(code, expected, http, hosts?)` le vérifie seul.

Paripesa tourne sur le moteur 1xBet : corps identique (`Summ: "0"`, `Type` 1 ou 2, `Source`/`CfView` 0),
`partner: 188`. Deux particularités : l'hôte redirige en 301/302 vers un miroir, et la vérification passe
par `GetCoupon`.

## Créer un code

```ts
import { saveParipesaCoupon } from "@/lib/paripesa-coupon";

const res = await saveParipesaCoupon(
  [
    // V1 sur un match SEGA en cours (Kind 1)
    { gameId: 777860654, type: 1, param: 0, odd: 4.61, live: false, virtual: true },
    // Score exact 1:0, encodé en 1.0
    { gameId: 777864783, type: 731, param: 1, odd: 11, live: false, virtual: true },
  ],
  fetch,
);
// => { success: true, code: "BT2XJ", host: "paripesa.ci", verified: true,
//      found: 2, expected: 2, error: null }
```

`found` et `expected` sont le nombre de matchs retrouvés par `GetCoupon` et le nombre envoyé. Un code
plus court que prévu reste affiché, marqué non vérifié, avec la raison.

## Redirections

`paripesa.com` répond `301` vers `rdrctpar24.lol`, qui renvoie `301` vers `paripesa.ci`, qui traite le
POST. `fetch` transformerait un 301 en GET ; `postAt` suit donc chaque saut à la main en gardant la
méthode et le corps, jusqu'à `MAX_HOPS` sauts. Au-delà : « Redirection Paripesa en boucle », et l'hôte
suivant est essayé.

## Mapping des marchés

Identique aux autres bookmakers du moteur 1xBet : 1/2/3 (1X2), 4/5/6 (double chance), 9/10 (total),
11/12 et 13/14 (totaux par équipe), 7/8 (handicap), 180/181 (les deux marquent), 182/183 (pair/impair),
731 (score exact, `Param` = domicile + extérieur / 1000).

## Vérifié en réel (8 déc. 2026)

- `SaveCoupon` sur `paripesa.ci` avec ce corps répond `{"Value": "5JYVJ", "Success": true}`.
- `GetCoupon` sur ce code rend les événements (`SportName: "SEGA Football"`, `MarketName: "V1"`).
- `paripesa.com` redirige bien et le POST passe après les sauts (`AQYVJ`).
- Le module complet : code `BT2XJ`, vérifié 3/3 (V1, les deux marquent, score exact 1:0).
- La cote bouge entre création et lecture (4,61 envoyé, 4,7 rendu) : c'est la cote du bookmaker qui fait
  foi, la nôtre n'est qu'un point de départ.

## Non vérifié

Le texte exact des refus (`Error`) sur ce partenaire. La création ne relance pas avec des cotes
rafraîchies : un refus remonte tel quel, avec son message.
