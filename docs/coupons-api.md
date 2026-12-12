# API de génération des codes coupon — les cinq plateformes

Référence unique des points d'entrée qui créent un code coupon dans Foot TV. Aucun mot de passe,
aucune clé, aucun JWT : la création d'un coupon est publique chez les cinq bookmakers. Ce fichier
décrit le protocole, pas un secret d'authentification — il n'en existe pas.

Toutes les plateformes tournent sur le moteur 1xBet : mêmes chemins, même forme d'événement, même
réponse `GetCoupon`. Ce qui change d'une plateforme à l'autre : l'hôte, `partner`, quelques champs du
corps `SaveCoupon`, et la lecture de vérification.

| Plateforme | Hôte | `partner` | Module | Fonction serveur |
|---|---|---|---|---|
| 1xBet | `1x-bet.com`, `1xbet.mobi` | `1` | `src/lib/onexbet-coupon.ts` | `src/lib/onexbet.functions.ts` |
| Coldbet | `coldbet1f.com` | `421` | `src/lib/coldbet-coupon.ts` | `src/lib/coldbet.functions.ts` |
| WinWin | `winwin-27480.pro` | `304` | `src/lib/winwin-coupon.ts` | `src/lib/winwin.functions.ts` |
| Paripesa | `paripesa.ci`, `paripesa.com` | `188` | `src/lib/paripesa-coupon.ts` | `src/lib/paripesa.functions.ts` |
| Betwinner | `betwinner.ci` | `152` | `src/lib/betwinner-coupon.ts` | `src/lib/betwinner.functions.ts` |

## Tronc commun

```
POST {host}/service-api/LiveBet/Open/SaveCoupon   → crée le code
POST {host}/service-api/LiveBet/Open/GetCoupon    → relit le code
Content-Type: application/json
```

Réponse de `SaveCoupon` :

```json
{ "Value": "M2GT6", "Id": 0, "Success": true, "Error": "", "ErrorCode": 0 }
```

`Value` est le code (5 caractères en général). Une réponse `Success: false` porte le refus du
bookmaker dans `Error`.

Réponse de `GetCoupon` : `Value.Events` contient les paris retenus, avec `GameId`, `Type`, `Param`,
`Coef`, `Expired`, `Block` et les noms d'équipes. Sans `partner` dans le corps, Betwinner répond
`ErrorCode: 1` (« Неверный код ») ; un code inconnu répond `ErrorCode: 100849`.

### Marchés (types 1xBet)

- `1` / `2` / `3` : 1, X, 2.
- `4` / `5` / `6` : double chance 1X, 12, X2.
- `7` / `8` : handicaps domicile / extérieur, seuil dans `Param`.
- `9` / `10` : plus / moins, seuil dans `Param` et obligatoire (`> 0`).
- `11`–`14` : totaux par équipe (domicile +, domicile −, extérieur +, extérieur −).
- `180` / `181` : les deux équipes marquent, oui / non.
- `182` / `183` : parité, paire / impaire.
- `731` score exact : `Param` = domicile + extérieur / 1000 (`2:1` → `2.001`, `0:0` → `0`).
- Un marché sans ligne envoie `Param: 0`.

`Kind` : `1` pour un match en jeu **ou virtuel SEGA** (même si le flux le dit `nonStarted`), `3`
seulement pour un match réel avant le coup d'envoi. Vérifié en direct : `Kind: 3` sur un SEGA se
recharge en « événements terminés ».

## 1xBet

```ts
ONEXBET_HOSTS = ["https://1x-bet.com", "https://1xbet.mobi"]
PARTNER = 1
```

Corps `SaveCoupon` :

```json
{
  "Events": [
    { "GameId": 779089138, "Kind": 1, "Type": 1, "Coef": 1.11, "Price": 1.11, "Param": 0, "PlayerId": 0, "Seconds": 0 }
  ],
  "Summ": "0", "Lng": "fr", "Vid": 0, "Source": 0, "Type": 1,
  "CfView": 0, "notWait": false, "partner": 1
}
```

`Type` vaut `1` pour un pari simple et `2` pour un combiné. `Coef` = `Price` = cote courante.
Jusqu'à `MAX_ATTEMPTS = 3` envois ; avant chaque nouvel essai, les cotes sont rafraîchies (le flux
1xBet bouge vite). Vérification : `GetCoupon` avec `{ Guid, Lng: "fr", partner: 1 }`, puis chaque
événement est comparé par `GameId`, `Type` et `Param`.

## Coldbet

```ts
COLDBET_BASE_URL = "https://coldbet1f.com"
COLDBET_HOST = "coldbet1f.com"
PARTNER = 421
```

Même corps que 1xBet (`Summ: "0"`, `Lng: "fr"`, `Vid: 0`, `Source: 0`, `Type: 1|2`, `CfView: 0`,
`notWait: false`, `partner: 421`).

Particularité : les cotes sont relues avant l'envoi depuis le flux
`GET /service-api/LiveFeed/Get1x2_VZip?sports=85&count=50&lng=fr&mode=4&country=96&partner=421&getEmpty=true&virtualSports=true&noFilterBlockEvent=true`.
Une cote absente du flux garde la cote stockée et lève un avertissement. Si le bookmaker répond
« price changed », un seul nouvel essai est fait avec les cotes fraîches.

Vérification : `GetCoupon` avec `{ Guid, Lng: "fr", partner: 421 }` ; le nombre d'événements rendus
doit être au moins celui envoyé.

## WinWin

```ts
WINWIN_HOSTS = ["https://winwin-27480.pro"]
WINWIN_PARTNER = 304
WINWIN_STAKE = 500
```

Corps `SaveCoupon` — la mise est stockée avec le code, aucune somme n'est engagée :

```json
{
  "notWait": true, "CheckCf": 1, "partner": 304, "AntiExpressCoef": 1, "Summ": 500,
  "Events": [
    {
      "GameId": 777454013, "Type": 1, "Coef": 1.86, "Param": 0, "PV": null,
      "PlayerId": 0, "Kind": 1, "InstrumentId": 0, "Seconds": 0,
      "Price": 0, "Expired": 0, "PlayersDuel": []
    }
  ],
  "Vid": 0
}
```

Vérification : `GetCoupon` avec `{ Guid, Lng: "fr", partner: 304 }`, comparaison par `GameId`,
`Type`, `Param`, en ignorant la cote (WinWin la recalcule au chargement). Le module sait aussi
recharger un coupon partagé : `{ Guid, Lng: "fr", partner: 304 }` via `loadCoupon`, code normalisé en
majuscules et validé par `/^[A-Z0-9]{4,8}$/u`. Code inconnu : `ErrorCode: 100849`.

## Paripesa

```ts
PARIPESA_HOSTS = ["https://paripesa.ci", "https://paripesa.com"]
PARIPESA_PARTNER = 188
MAX_HOPS = 4
```

Même corps que 1xBet (`Summ: "0"`, `Lng: "fr"`, `Vid: 0`, `Source: 0`, `Type: 1|2`,
`CfView: 0`, `notWait: false`, `partner: 188`).

Particularité : le miroir répond `301`/`302` vers un autre hôte. La redirection est suivie **à la
main** (`redirect: "manual"`), en conservant la méthode `POST` et le corps, jusqu'à 4 sauts. Laisser
`fetch` suivre la redirection transformerait le `POST` en `GET` et Paripesa ne répondrait pas.

Vérification : `GetCoupon` avec `{ Guid, Lng: "fr", partner: 188 }` (code normalisé en majuscules),
comparaison par nombre d'événements retrouvés, pas par type.

## Betwinner

```ts
BETWINNER_HOSTS = ["https://betwinner.ci"]
BETWINNER_PARTNER = 152
BETWINNER_GROUP = 2625
BETWINNER_COUNTRY = 96
BETWINNER_CURRENCY = 27
```

Corps `SaveCoupon` :

```json
{
  "Events": [
    {
      "GameId": 779089138, "Type": 1, "Coef": 1.11, "Param": 0, "PV": null,
      "PlayerId": 0, "Kind": 1, "InstrumentId": 0, "Seconds": 0,
      "Price": 0, "Expired": 0, "PlayersDuel": []
    }
  ],
  "Vid": 0, "partner": 152, "Lng": "fr", "CfView": 0, "CalcSystemsMin": false,
  "Group": 2625, "Country": 96, "Currency": 27, "SaleBetId": 0,
  "IsPowerBet": false, "WithLobby": false
}
```

`Group`, `Country` et `Currency` viennent de la configuration du site betwinner.ci. En plus des
en-têtes JSON habituels, la requête du site porte `is-srv: false`,
`x-app-n: __BETTING_APP__`, `x-svc-source: __BETTING_APP__`, `x-requested-with: XMLHttpRequest`,
`Origin` et `Referer`.

Vérification : `GetCoupon` avec `{ Guid, partner: 152 }` — pas de `Lng`. Comparaison par `GameId`,
`Type`, `Param`, jamais par la cote : Betwinner réécrit une cote live au chargement (`2.736` envoyé,
`2.735` rendu) et un écart important fait échouer `GetCoupon`. Codes d'erreur : `0` succès,
`1` paramètre manquant, `100849` code inconnu.

## Comportement commun côté serveur

- Réseau injecté (`http`) : les tests n'appellent jamais un bookmaker.
- Délai de 7 s par requête (`AbortSignal.timeout`).
- Un hôte injoignable (réseau, HTTP non 200, corps illisible) fait passer au miroir suivant ; un
  refus du bookmaker arrête tout, un autre miroir donnerait la même réponse.
- `verified` : `true` quand la relecture rend les mêmes paris, `false` quand elle rend autre chose,
  `null` quand elle n'a pas pu être lue (le code n'est alors ni confirmé ni infirmé).
- Aucune création ne place de pari. Placer un pari exige les cookies de session et un JWT
  (`x-auth`), hors périmètre de ces modules.

## Codes créés en direct (12 déc. 2026)

Même coupon de 3 matchs, un code par plateforme :

| Plateforme | Code | Relecture |
|---|---|---|
| 1xBet | `HN7T6` | ✓ vérifié |
| Coldbet | `3N7T6` | ✓ vérifié |
| WinWin | `GN7T6` | ✓ vérifié |
| Paripesa | `CN7T6` | ✓ vérifié (3/3 matchs) |
| Betwinner | `BN7T6` | ✓ vérifié |

Betwinner seul : `M2GT6` (Como–Bologna, V1), relu avec `GetCoupon` sans authentification.

## Mise en garde

Ces API ne sont pas documentées publiquement et peuvent changer de domaine, de `partner` ou de
champs sans préavis. Les hôtes sont donc des constantes remplaçables, et la relecture `GetCoupon`
est la seule preuve qu'un code existe. La création de coupons reste soumise aux conditions
d'utilisation de chaque opérateur : le débit est à la charge de l'intégrateur, pas du site.
