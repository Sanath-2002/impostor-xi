# Football dataset
Schema: {id:string,name:string,aliases:string[],nationality:string,position:"GK"|"DF"|"MF"|"FW",clubs:string[],categories:string[],difficulty:"easy"|"medium"|"hard",sources:string[],reviewedOn:string}. Clubs represent historical affiliations, not current roster. Categories: all (implicit), legends, barcelona, premier-league, la-liga, serie-a, bundesliga, ligue-1, world-cup. Curate 500 unique entries for release; begin with 30 reviewed fixtures. Difficulty editorial, not statistical. Record factual source URLs and review date; do not fabricate verification or scrape against terms. Use factual names only, no copyrighted photos or copied biographies. Verify each entry against reputable public records; aliases must not ambiguously match multiple players in same pool (omit ambiguous aliases). Validate unique IDs, required fields, category enum, dates and alias normalization. Require >=10 eligible entries for selectable category/difficulty combinations; disable smaller pools. No live API. Dataset target is not supplied by this documentation pack; implementation must create and review it.

The [release dataset](../../packages/dataset/src/release.json) contains 500 footballers. The [30-player fixture](../../packages/dataset/src/fixtures.json) remains available for regression tests.

## Release sources and scope

The [FIFA Qatar 2022 final squad list](https://fdp.fifa.org/assetspublic/ce44/pdf/SquadLists-English.pdf) supplies national team, role and club affiliations. World Cup means named in the final squad list, including unused players. Each player record links to its team page. The browser and server use the same checked-in snapshot without a live data dependency.

League pools use the listed club’s 2022–23 top-flight membership. The sources are the [Premier League table](https://www.premierleague.com/en/tables/premier-league/2022-23/matchweek-31), [La Liga fixtures](https://www.laliga.com/laliga-easports/resultados/2022-23/jornada-38), [Lega Serie A matchday record](https://img.legaseriea.it/vimages/6478b8f1/2022-23_A_UNICO_UNI_38_ROMSPE.pdf#page=8), [Bundesliga fixtures](https://www.bundesliga.com/en/bundesliga/matchday/2022-2023/34) and [UEFA’s Ligue 1 season summary](https://editorial.uefa.com/resources/0285-190255261841-9bf57d56cc0b-1000/uefa_first_division_clubs_2023-24.pdf#page=22). For Cristiano Ronaldo, the [Premier League transfer record](https://www.premierleague.com/es/news/2915108) supplies his Manchester United affiliation.

Barcelona includes names from the official club archive and the Barcelona affiliations listed by FIFA. Legends is the historical Barcelona selection retained from the reviewed fixtures. Classic includes the full catalog. Difficulty is editorial. Selection uses national-team experience as a starting point and prioritizes familiar names in Easy, with each available league balanced across the three tiers. Alternative spellings are included when they are useful and unambiguous.

| Pool | Easy | Medium | Hard |
| --- | ---: | ---: | ---: |
| Classic | 168 | 168 | 164 |
| Legends | 10 | 10 | 10 |
| Barcelona | 15 | 13 | 16 |
| Premier League | 45 | 45 | 44 |
| La Liga | 28 | 29 | 27 |
| Serie A | 22 | 22 | 21 |
| Bundesliga | 26 | 26 | 25 |
| Ligue 1 | 20 | 18 | 17 |
| World Cup | 162 | 161 | 154 |

Exact name matching folds case and accents, removes apostrophes, treats other punctuation as a word boundary and collapses whitespace. Dataset validation rejects ambiguous normalized names and aliases within a difficulty because the implicit Classic pool contains every category at that difficulty.
