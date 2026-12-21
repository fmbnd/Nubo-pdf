# Nubo PDF visual identity

<img src="public/brand/nubo-wordmark.svg" width="260" alt="Nubo PDF">

**Your documents. Your control.**

The folded N refers to the edge of a sheet of paper. Keep the document prominent in the editor. Use the larger illustration of glass pages and a padlock on the project website and in announcements.

## Assets

| File | Use |
| --- | --- |
| [Symbol](public/brand/nubo.svg) | Browser tabs and square icons, down to 16 px |
| [Wordmark](public/brand/nubo-wordmark.svg) | Light backgrounds, at least 120 px wide. The lettering is outlined so it works without installed fonts. |
| [Project banner](docs/nubo-banner.png) | 1280 × 640 image for the README and social previews |
| [Editor screenshot](public/brand/editor.png) | 1280 × 865 view of the three-page sample |
| [Protection illustration](public/brand/protection.webp) | Website hero on white |

Leave at least a quarter of the symbol’s height clear on each side. Preserve the proportions and colors of the full mark. Spell the name **Nubo PDF** in text. When using the symbol next to the name in a link, give the image an empty alt attribute so screen readers announce the name once.

## Color and type

Use the shared values in [brand.css](brand.css) for both the website and editor.

| Color | Value | Use |
| --- | --- | --- |
| Ink | `#101A31` | Headlines and primary text |
| Blue | `#224FEC` | Primary actions, keyboard focus and selected tools |
| Deep blue | `#173BBF` | Hover state for primary actions |
| Slate | `#505D73` | Captions and supporting text |
| Pale blue | `#E9EFFF` | Selected tool backgrounds |
| White | `#FFFFFF` | Pages, dialogs and toolbars |

Set the interface in Inter. Use medium weight for controls and heavier type for headings. Keep the blue fill for the primary action in each group. Indicate state with labels, outlines or icons as well as color.

## Interface and language

- Group file actions in the header. Keep reading and editing tools close to the page. Let readers hide the thumbnail pane and fit the document to the available width.
- Use short labels that state the result, such as **Export PDF** and **Encrypt copy**. Warn people before discarding edits.
- Explain exactly where files are processed. Describe file protection as experimental. Avoid promises of absolute security.

## Open design references

- [IBM Carbon](https://github.com/carbon-design-system/carbon) informed the spacing, toolbar groups and action hierarchy.
- [Inclusive Design Principles](https://github.com/ThePacielloGroup/inclusive-design-principles) informed the visible keyboard focus, named controls and adjustable reading area.
- [Inter](https://github.com/rsms/inter) is served locally through Fontsource. [Radix Colors](https://github.com/radix-ui/colors) provides the neutral slate scale. The editor uses [Lucide](https://github.com/lucide-icons/lucide) icons. See the [license notices](public/licenses/).

The glass illustration and the architectural image in the sample document were generated for Nubo PDF. The editor screenshot shows the running app.
