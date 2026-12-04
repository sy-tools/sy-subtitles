# Glossary

Sahaja Yoga terminology dictionary (EN → UK) and subtle system reference.

**Status: v4** — EN → UK term dictionary + chakra system reference, optimized for the LLM translator agent.

## Structure

```
glossary/
  terms_lookup.yaml    # EN → UK terms, with disambiguation context where needed
  chakra_map.yaml      # Chakra/deity/channel EN → UK mapping
  chakra_system.yaml   # Full subtle system reference (on demand)
  corpus/              # Optional EN+UK transcript cache (gitignored,
                       # populated by `tools.fetch_transcripts`)
    index.yaml         # Talk listing
    {slug}/en.txt      # English transcript
    {slug}/uk.txt      # Ukrainian transcript
  AGENTS.md            # Translator agent instructions (CLAUDE.md imports it)
  README.md            # This file
```

## Agent Loading Strategy

| File | When to load |
|---|---|
| `terms_lookup.yaml` | Always |
| `chakra_map.yaml` | Always |
| `chakra_system.yaml` | On demand (deep subtle system topics) |

Sizes are not written here: they change with every entry (`wc -c glossary/*.yaml`).

## terms_lookup.yaml

`en` / `uk` pairs organized by thematic sections: Subtle System, Spiritual
States, Key Concepts, Puja and Rituals, Deities, Sacred Geography, etc.

An entry carries `context:` only when its translation needs it:
- Terms with variant Ukrainian translations (`/` in `uk` field)
- Gender-specific forms (сахаджа йоґ / сахаджа йоґиня)
- Non-obvious translations (catching → блокування, surrender → віддача на милість)
- Dialogue labels (ШМ, СЙ)

## chakra_map.yaml

Translation-oriented extract from `chakra_system.yaml`:
- 9 main chakras with deity names (left/centre/right) EN → UK
- 4 sub-chakras (Hamsa, Lalita, Shri Chakra, Ekadasha Rudra)
- 7 above-Sahasrara centres
- 3 channels (Ida, Pingala, Sushumna)
- 10 Primordial Masters, 10 Incarnations of Vishnu
- 14 other deities, 13 scripture names
- Mantra formula reference

## chakra_system.yaml – Full Reference

Complete subtle system encyclopedia (loaded on demand):
- Etymologies, Sanskrit IAST, meanings
- Body part projections, colors, petals, elements
- Six Enemies with remedies and mantras
- Affirmations (centre/left/right) in Ukrainian
- Bija mantras, sacred word mantras
- Three Granthis, Three Gunas, Three Great Mantras

## Transliteration Conventions

Follows the Ukrainian Mantra Book (Книга Мантр Сахаджа Йоґи, Київ, 2014):

| Convention | Rule | Example |
|---|---|---|
| Sanskrit 'g' | ґ (not г) | Ґанеша, Аґія, Ґуру |
| Aspirate 'dh' | дх | бандхан, Свадхістхана, Вішуддхі |
| Sanskrit short 'i' | і | Шіва, Садашіва |

## Sources

- SY Mantrabook, UK Slim Edition 2025 (English)
- Книга Мантр Сахаджа Йоґи, 3rd ed., Kyiv 2014 (Ukrainian)
- Ukrainian-translated talks from amruta.org (1970–2008), via `tools.fetch_transcripts`
- 1983-07-24 Guru Puja, Lodge Hill, UK (original analysis)
