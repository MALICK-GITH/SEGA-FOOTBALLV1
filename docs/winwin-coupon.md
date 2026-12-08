# Module winwin_coupon

Fichiers : `src/lib/winwin-coupon.ts` (module isolé, constantes en tête),
`src/lib/winwin.functions.ts` (fonctions serveur appelées par la page Coupon),
`src/test/winwin-coupon.test.ts` (tests, HTTP simulé, aucun appel réseau réel).

Opérations : `saveCoupon(legs, http, hosts?)` crée un code, `loadCoupon(code, http, hosts?)`
recharge un coupon partagé. `http` est `fetch` en production, une fausse fonction dans les tests.

WinWin tourne sur le moteur 1xBet : mêmes chemins `/service-api/LiveBet/Open/...`, mêmes types de
marché. Ce qui change : l'hôte (`WINWIN_HOSTS`), `partner: 304`, une mise `Summ: 500` stockée avec
le coupon, et l'absence de `Type` dans le corps.

## Créer un code

```ts
import { saveCoupon } from "@/lib/winwin-coupon";

const result = await saveCoupon(
  [
    // V1 sur un match SEGA en cours (Kind 1)
    { gameId: 777454013, type: 1, param: 0, odd: 1.86, live: true },
    // Plus de 2,5 sur un match réel avant le coup d'envoi (Kind 3)
    { gameId: 777454014, type: 9, param: 2.5, odd: 1.88, live: false },
  ],
  fetch,
);
// => { success: true, code: "626ZF", host: "winwin-27480.pro", error: null }
```

Le corps envoyé à `SaveCoupon` : `{ notWait: true, CheckCf: 1, partner: 304, AntiExpressCoef: 1,
Summ: 500, Events: [...], Vid: 0 }`, chaque événement portant `Kind`, `Coef`, `Param`, `Price: 0`,
`Expired: 0`, `PlayersDuel: []`.

## Charger un coupon

```ts
import { loadCoupon } from "@/lib/winwin-coupon";

const coupon = await loadCoupon("626ZF", fetch);
// => { success: true, code: "626ZF", summ: 500, events: [{ home, away, league, market, group, odd, start }] }
```

Le code est normalisé (majuscules, espaces retirés) et doit faire 4 à 8 caractères alphanumériques,
sinon rien n'est envoyé. `{"Success": false, "Error": "Code incorrect", "ErrorCode": 100849}` remonte
tel quel en `error`.

## Miroirs

`winwin-27480.pro` est un miroir : il change. `WINWIN_HOSTS` porte l'hôte courant, les deux fonctions
acceptent une liste d'hôtes en dernier argument. Un hôte injoignable (réseau, HTTP non 200, corps
illisible) fait passer au suivant ; un refus du bookmaker arrête tout, un autre miroir donnerait la
même réponse.

## À ne pas confondre

- Le code coupon (`SaveCoupon` / `GetCoupon`, 5 caractères) est public : c'est ce module.
- Le « code promo » de `winwin.co.ci/code-promo/` est marketing, et le champ promo de `MakeBetWeb`
  est un bonus : rien à voir.
- Placer le pari (`MakeBetWeb`) exige le JWT `x-auth` et les cookies de session : hors périmètre.

## Vérifié en réel (7 déc. 2026)

- `GetCoupon` sur un code inconnu répond `{"Success": false, "Error": "Code incorrect", "ErrorCode": 100849}`.
- `SaveCoupon` accepte le corps du module : `{"Value": "MYBK3", "Success": true}`.
- Un match du flux Foot TV (id 777454013, Italie - Allemagne) est reconnu par WinWin : le code créé se
  recharge avec `Opp1`/`Opp2`, `Liga`, `MarketName`, `GroupName`, `Coef` et `Start`.
- **Kind 1 pour un match en cours ou un match SEGA virtuel**, même quand le flux le dit `nonStarted` :
  WinWin les voit en jeu. Kind 3 seulement pour un match réel avant le coup d'envoi. Un Kind 3 sur ces
  matchs se recharge en « événements terminés » — c'était le bug qui cassait la création.
- **Score exact encodé** : `Param` = domicile + extérieur / 1000 (1:0 → 1.0, 2:1 → 2.001). Un `Param: 0`
  crée un coupon « Score exact 0-0 », pas la sélection voulue.
- Marchés acceptés, testés en direct : 1X2, double chance, BTTS (180/181), total avec seuil (9/10),
  score exact (731).
- WinWin **recalcule la cote** au chargement : `Coef` 1,5 envoyé, 1,864 rendu pour la même sélection.
  La cote stockée sert de point de départ, pas de vérité.
- Un coupon créé par le module se recharge : 3 matchs sur 3 retrouvés, `V1` et `Score exact 1-0` compris.

## Non vérifié

`AntiExpressCoef`, `CheckCf`, `InstrumentId` et `Price: 0` sont envoyés tels que relevés sur la
plateforme. Le format d'objet de `Value` (`Guid` / `Code` / `Coupon`) est accepté en plus de la chaîne,
au cas où un miroir réponde autrement. `Summ` reste la mise affichée dans le coupon, aucune mise n'est
engagée.
