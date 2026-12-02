# Data source access: feat-005 (M2 constraint data tools)

What the owner needs to sign up for, request or decide before feat-005's tools can be built, and the
env vars each one becomes. Covers the MVP-phase tools in PRD "Tools and data sources" for the four
constraint lenses plus `web_search`. Access terms were checked on 2026-12-02; "Later" tools are not listed.

All keys are server-only: set them in `.env.local` for local work and in Vercel (Production + Preview,
marked sensitive). Never prefix them with `NEXT_PUBLIC_`. The env var names below are proposals; feat-005
adds them to `.env.example` and `docs/INFRASTRUCTURE.md` when it builds each tool.

## Checklist

Start the **long-lead** items now: they wait on a person replying, and feat-005 is also blocked on
feat-004 (tool runtime, cutoff wrapper, `tool_calls` logging), so there is time.

| # | Item | Tool(s) | Action | Env var(s) | Lead time |
| --- | --- | --- | --- | --- | --- |
| 1 | **Web search provider** | `web_search` | Decide which provider (see below), then create a key | `EXA_API_KEY` (or `TAVILY_API_KEY` / `BRAVE_SEARCH_API_KEY`) | Instant, after the decision |
| 2 | **ACLED** account | `get_unrest_events`, `get_conflict_events` | Register at myACLED; check your account tier allows recent event-level data | `ACLED_EMAIL`, `ACLED_PASSWORD` | **Long-lead**: account approval |
| 3 | **UCDP** API token | `get_conflict_events` | Email the API maintainer (address in the [UCDP API docs](https://ucdp.uu.se/apidocs/)) describing the project | `UCDP_API_TOKEN` | **Long-lead**: manual reply |
| 4 | **FRED** API key | `get_series` | Create a free key at fred.stlouisfed.org (My Account → API Keys) | `FRED_API_KEY` | Instant |
| 5 | **UN Comtrade** subscription key | `get_trade_flows` | Sign up at the Comtrade Developer portal, subscribe to the free product | `COMTRADE_API_KEY` | Instant |
| 6 | **Global Fishing Watch** token | `get_vessel_activity` | Register, then create a token on the API token page | `GFW_API_TOKEN` | Instant |
| 7 | **IFES ElectionGuide** (optional) | `get_election_calendar` | Request API credentials from IFES, or skip and use the free public calendar | `ELECTIONGUIDE_API_TOKEN` | **Long-lead**: manual reply |
| 8 | **Contact User-Agent** | Wikipedia, IMF, others | Choose a contact string for the User-Agent header (e.g. a project URL or an email you are happy to publish to APIs) | `DATA_SOURCES_USER_AGENT` | Decision only |

No key needed: Wikipedia, V-Dem, IMF WEO, World Bank, IMF PortWatch, OFAC SDN, OpenSanctions bulk data,
Constitute, EUR-Lex SPARQL, UN Treaty Collection.

## Decisions for the owner

### 1. Which web search provider

The PRD leaves it open ("Exa, Tavily or Brave"). The cutoff rule needs a publish-date filter and a
publish date on each result (undated results are dropped), so that is the main criterion.

| Provider | Free allowance (reported, late 2026) | Date filtering | Notes |
| --- | --- | --- | --- |
| **Exa** (recommended) | About $10 of credit per month, no card | `startPublishedDate` / `endPublishedDate`; results carry `publishedDate` | Best fit for the cutoff rule |
| Tavily | 1,000 credits per month (basic search = 1, advanced = 2), no card | Date range parameters on search | Credits run out fast with advanced search |
| Brave | About $5 of credit per month; card reportedly required, the old free plan is gone | `freshness` accepts a custom date range | Least AI-oriented output |

Pricing figures come from third-party write-ups and differ between them; check each provider's pricing
page before choosing. Date-filter parameter names are from each provider's API reference as I know it:
confirm them when building the tool. Nine agents per run use web search, so expect to outgrow the free
tier and set a spend cap with the provider.

### 2. The User-Agent contact string

Wikimedia's API policy asks clients to send a descriptive User-Agent with a way to contact the operator,
and the IMF API rate-limits by User-Agent. Pick what to put there; nothing personal goes in by default.

## Findings that change the PRD

feat-005's description says "confirm the remaining sources' access terms first". Checking them turned up
four differences from the PRD's Access column; the PRD should be updated when feat-005 starts:

- **OpenSanctions API keys are not for personal projects.** Free API keys now go to journalists and
  public-interest organizations; hobby and personal projects are excluded. The bulk data is free for
  non-commercial use (CC BY-NC 4.0) with no key. Proposal: `get_sanctions` uses the OFAC SDN list (US
  government, no key) plus a periodically downloaded OpenSanctions bulk file, not the API.
- **UCDP now needs a token** (since February 2026), requested by email, sent as the `x-ucdp-access-token`
  header. The PRD says "Free account".
- **ACLED moved to OAuth.** The old access keys stopped working in September 2025; the API now takes a
  password-grant OAuth token (`/oauth/token`, client ID `acled`) from your myACLED email and password,
  valid 24 hours, with a refresh token. So the app stores the password, not a key, and caches the token.
  ACLED account tiers limit what data you get; I couldn't find a published tier breakdown, so check
  that your account returns recent event-level data before relying on it for live runs.
- **ElectionGuide's API needs credentials**, requested from IFES. The calendar and a subset of the data are
  free on the public site for non-commercial use. The PRD says "Free". Either request credentials or
  build `get_election_calendar` on the public calendar.

## Per-source notes

### Political

- **Wikipedia opinion polls** (`get_polls`): MediaWiki API, no key. Needs the User-Agent above. Poll
  tables are parsed from page wikitext, so parsing breaks when editors change table layouts.
- **IFES ElectionGuide** (`get_election_calendar`): see the findings above. API format is JSON with an
  auth token; the codebook (v2) documents the fields.
- **V-Dem** (`get_regime_profile`): free download, no key, annual releases (CC BY-SA). Not an API: pin a
  dataset version and load the needed variables into Postgres or a checked-in extract. The full dataset is
  large, so pick variables first.
- **ACLED** (`get_unrest_events`): see the findings above. Shared with the geopolitical lens.

### Macroeconomic and financial

- **FRED / ALFRED** (`get_series`): one free key covers both; ALFRED vintages use `realtime_start` /
  `realtime_end`, which is how the "as published on the date" cutoff works.
- **IMF World Economic Outlook** (`get_country_macro`): open, no key. The legacy IMF data portal is
  retired; use the SDMX API at `api.imf.org` (data.imf.org). **World Bank** indicators API: no key.
- **UN Comtrade** (`get_trade_flows`): free key, 500 calls per day and 100,000 records per call per the
  Comtrade wiki (one third-party source says 100 per day: check the portal). Data is revised, so the
  cutoff is best effort, as the PRD says.

### Geopolitical

- **IMF PortWatch** (`get_chokepoint_transits`): free ArcGIS feature services, no key; lags a few days.
- **Global Fishing Watch** (`get_vessel_activity`): token issued instantly, doesn't expire, sent as a
  Bearer header. Non-commercial only (CC BY-NC 4.0), and the terms require attribution ("Powered by Global
  Fishing Watch", linked) wherever its data is shown, so the run report's evidence ledger needs that line.
- **ACLED and UCDP** (`get_conflict_events`): see the findings above.
- **OFAC SDN and OpenSanctions** (`get_sanctions`): see the findings above.

### Legal

- **Constitute Project** (`get_constitution`): JSON API at `constituteproject.org/service/`, no key.
  Content is CC BY-NC 3.0.
- **EUR-Lex** (`get_treaty`): use the Publications Office SPARQL endpoint (no key) rather than the EUR-Lex
  SOAP web service, which needs a registered account. **UN Treaty Collection**: no API; status pages are
  scraped.

## Licensing

GFW, OpenSanctions bulk data and Constitute are non-commercial only (as is ACLED's standard licence), and
V-Dem is share-alike. That fits the PRD's personal-tool scope; it stops fitting if Fortuna ever becomes a
product (PRD "Tools and data sources", progress.md "Blockers / Risks").

## Sources

- ACLED: [API getting started](https://acleddata.com/api-documentation/getting-started),
  [myACLED FAQ](https://acleddata.com/myacled-faqs), [acledR news](https://ftp.fau.de/cran/web/packages/acledR/news/news.html)
- UCDP: [API documentation](https://ucdp.uu.se/apidocs/)
- OpenSanctions: [Free and non-commercial use](https://www.opensanctions.org/docs/commercial/exemption/),
  [API authentication](https://www.opensanctions.org/docs/api/authentication)
- IMF: [IMF API resource page](https://data.imf.org/en/Resource-Pages/IMF-API),
  [readimf README](https://cran.r-project.org/web/packages/readimf/readme/README.html)
- IFES: [ElectionGuide codebook v1.1](https://www.ifes.org/sites/default/files/migrate/electionguide_codebook_v1.1.pdf),
  [ElectionGuide expansion announcement](https://www.ifes.org/news/every-election-everywhere-ifes-announces-expansion-electionguide-database)
- Constitute: [Data page](https://constituteproject.org/content/data)
- UN Comtrade: [Subscriptions (Comtrade wiki)](https://comtradewiki.azurewebsites.net/?p=78)
- Global Fishing Watch: [License and rate limits](https://globalfishingwatch.org/our-apis/documentation/docs/license-rate-limits),
  [Authentication](https://globalfishingwatch.org/our-apis/documentation/docs/authentication)
- Web search pricing: [Tavily credits](https://docs.tavily.com/guides/api-credits),
  [Brave pricing](https://api-dashboard.search.brave.com/documentation/pricing),
  [Tavily vs Exa (You.com)](https://you.com/resources/tavily-vs-exa),
  [Free Brave Search API 2026](https://apiserpent.com/blog/free-brave-search-api)
