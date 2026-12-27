# Tile Flooring Installation

Live catalog root: `373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0`

This note replaces the old Prep / Install / Finish snapshot. Classify phases from columns (`is_standard`, `is_linked`, `source_phase_id`, `source_project_id`), never from names.

## Owned phases

These rows are authored on the host (`is_standard` is not true, `is_linked` is not true, `source_phase_id` and `source_project_id` are null):

| Phase | Id |
| ----- | -- |
| Prepare subfloor | `29f8a65e-22a3-42ff-8159-ed3a31bbd012` |
| Install | `b4dfcd6d-edfa-4099-ae7f-2ea443acfbeb` |
| Grout & Finish | `bab07c52-f77c-4ad0-94ec-f94da18afc88` |

Owned work includes substrate assessment, underlayment alternates, layout, set, in-process QC, grout, and finish QC. Quality-gated extras on the live host include Inspect set tile before cure (`min_quality_goal = great`) and leveling clips, grout sealer, and Final finish inspection (`professional`).

Layout and reference lines is the first reversible owned win on Install, before mortar.

## Adopted / linked phases

Remove Tile Floor on this host is linked from Tile Flooring Demolition (`a118dafe-b290-4c76-932a-7cf580ff9d81`). Ugly-middle demo copy, dust, and walkable-floor timing belong on that source template. Do not patch them on the host.

Other adopted work on the live host (dust control, fixture and baseboard removals, paint, and related trades) stays on its source template.

## Quality content

Three `project_quality_levels` rows exist. Live `example_image_urls` are placehold.co placeholders, not finish photos. Do not invent replacement URLs. The Quality tool shows that finish photos are missing until real examples are authored.

QC outputs historically stored tolerances in `requirement` with empty `allowances`. Acceptance bars for lippage, flatness, joint variation, and coverage belong in `allowancesByQuality`. Good is the industry minimum already authored on those requirements. Professional is the tightest authored bar.

Last-chance flags belong on layout, set-tile plane checks while mortar is plastic, and Inspect set tile before cure.
