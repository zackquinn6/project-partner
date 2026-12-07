/**
 * Tile Flooring outputs + PFMEA second pass generator.
 * Usage:
 *   node scripts/generate-tile-outputs-pfmea-second-pass.mjs
 *   node scripts/generate-tile-outputs-pfmea-second-pass.mjs --bundle
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'supabase/migrations');
const PROJECT_ID = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0';
const TS = '202612071900';
const doBundle = process.argv.includes('--bundle');

const QC = {
  visual: 'Visual inspection',
  dimensional: 'Dimensional / flatness measurement',
  sample: 'Sample / frequency check',
  functional: 'Short functional check',
  hold: 'Hold / soak / flood / pressure test',
};

function uuidFrom(seed) {
  const h = crypto.createHash('sha1').update(`tile-sp2:${seed}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function sqlStr(v) {
  if (v === null || v === undefined) return 'NULL';
  return `'${String(v).replace(/'/g, "''")}'`;
}
function sqlJson(v) {
  return `${sqlStr(JSON.stringify(v))}::jsonb`;
}
function sqlNum(v) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return 'NULL';
  return String(Number(v));
}

function projectResolve() {
  return `
  SELECT id INTO v_project_id
  FROM public.projects
  WHERE id = '${PROJECT_ID}'::uuid OR public_key = 'tile-flooring'
  ORDER BY CASE WHEN id = '${PROJECT_ID}'::uuid THEN 0 ELSE 1 END
  LIMIT 1;
  IF v_project_id IS NULL THEN
    RAISE EXCEPTION 'Tile Flooring Installation root project not found.';
  END IF;`.trim();
}

function ownedFilter(alias = 'pp') {
  return `${alias}.project_id = v_project_id
    AND coalesce(${alias}.is_standard, false) IS NOT TRUE
    AND coalesce(${alias}.is_linked, false) IS NOT TRUE
    AND ${alias}.source_phase_id IS NULL
    AND ${alias}.source_project_id IS NULL`;
}

function o(partial) {
  return {
    description: partial.description || partial.requirement,
    type: partial.type || 'performance-durability',
    keyInputs: partial.keyInputs || [],
    potentialEffects: partial.potentialEffects || '',
    photosOfEffects: partial.photosOfEffects || false,
    mustGetRight: partial.mustGetRight ?? true,
    allowances: partial.allowances || '',
    referenceSpecification: partial.referenceSpecification || '',
    ...partial,
  };
}

/** step_id -> kept outputs (post-consolidation, quantified) */
const STEPS = {
  '17c7f59c-5920-4dfd-89ee-4394d87bb6d0': {
    title: 'Clean and inspect subfloor',
    step_type: 'scaled',
    outputs: [
      o({
        id: 'out-m1a',
        name: 'Subfloor clean and bondable',
        type: 'performance-durability',
        requirement:
          'The full tile area is free of dust, oil, curing compound, loose paint, and adhesive residue; a wipe glove shows no transfer before mortar.',
        qualityChecks:
          'Visual inspection: walk 100% of the field under bright light; reject any bond breaker patch larger than a coin. Wipe test at 4 corners plus center.',
      }),
      o({
        id: 'out-ci-flat',
        name: 'Substrate flatness within tile limit',
        type: 'performance-durability',
        requirement:
          'With any tile edge >=15 in: variation <=1/8 in in 10 ft and <=1/16 in in 2 ft. With all edges <15 in: <=1/4 in in 10 ft and <=1/16 in in 1 ft. Record measured max gaps.',
        qualityChecks:
          'Dimensional / flatness measurement: 8 ft or longer straightedge on a 10 ft grid plus doorways; log gap with feeler gauge or marked shim; sample every bay and each change of plane.',
        referenceSpecification: 'ANSI A108.02 / TCNA Handbook flatness for tile size',
      }),
      o({
        id: 'out-m1c',
        name: 'Substrate type and moisture recorded',
        type: 'none',
        requirement:
          'Substrate category (wood / concrete) and the moisture test result required by the membrane or mortar data sheet are written on the run record before underlayment starts.',
        qualityChecks:
          'Sample / frequency check: one moisture reading per room (or per slab pour) when the product sheet requires RH/MVER; attach the selected limit and measured value to the plan.',
      }),
      o({
        id: 'out-ci-moist',
        name: 'Substrate sound and dry enough',
        type: 'performance-durability',
        requirement:
          'No soft, rotten, or bounce-failed panels remain; moisture is at or below the selected product-sheet limit for the underlayment path chosen.',
        qualityChecks:
          'Short functional check: heel-drop / bounce walk on 2 ft grid; mark and quarantine soft spots. Confirm recorded moisture <= selected sheet limit before cover.',
      }),
    ],
  },
  'd6b793a9-f226-458b-ad2e-51e9ac73e875': {
    title: 'Spread mortar for membrane',
    step_type: 'scaled',
    outputs: [
      o({
        id: 'out-m2a',
        name: 'Mortar mixed to data sheet ratio',
        requirement:
          'Mortar is mixed at the published water:powder ratio, slaked the published minutes, and remixed with no liquid added after slake; pot life clock starts at first mix.',
        qualityChecks:
          'Sample / frequency check: weigh or measure water for every bag; reject any batch that receives water after slake or exceeds pot life.',
      }),
      o({
        id: 'out-m2b',
        name: 'Combed mortar wet and ready',
        requirement:
          'Mortar is combed at the membrane-specified notch over no more area than can be embedded inside the published open time; ridges stand without skinning.',
        qualityChecks:
          'Visual inspection: fingertip on ridge tops every 10 sq ft; if skinning started, scrape and recomb fresh mortar before placing sheet.',
      }),
      o({
        id: 'out-tm-cov',
        name: 'Membrane thinset coverage ready',
        requirement:
          'Before accepting the sheet, dry coverage under a test lift is >=80% with ridges collapsed into the fleece and no void larger than 2 sq in.',
        qualityChecks:
          'Sample / frequency check: lift a 1 sq ft corner after embed on the first sheet and again every 50 sq ft; photograph contact face.',
        referenceSpecification: 'Membrane manufacturer + ANSI A108.5 contact intent',
      }),
    ],
  },
  '1fa3c0bd-cf6f-4712-9bc8-121edebe676d': {
    title: 'Embed membrane and detail seams',
    step_type: 'scaled',
    outputs: [
      o({
        id: 'out-mem-bond',
        name: 'Membrane bonded with sealed seams',
        requirement:
          'Fleece contact is continuous across the field (>=80% transfer on lift checks); seam overlaps or bands meet the printed width; corners and penetrations match the printed detail with no voids under the sheet.',
        qualityChecks:
          'Sample / frequency check: lift check first sheet + every 50 sq ft; measure seam overlap at 3 seams per room against the print; probe corners with a blunt tool for hollow spots.',
      }),
    ],
  },
  '90428c0f-db43-4efe-9906-3e1469f9b7ba': {
    title: 'Cut and fit backer panels',
    step_type: 'scaled',
    outputs: [
      o({
        id: 'out-b1a',
        name: 'Panels cut and dry-laid to plan',
        type: 'none',
        requirement:
          'Panels are dry-laid full sheets first; no perimeter or field strip is narrower than 2 in unless the panel print allows a smaller minimum; cuts fit without forcing.',
        qualityChecks:
          'Dimensional / flatness measurement: tape every cut strip at walls and openings; reject any strip <2 in (or the print minimum if stricter).',
      }),
      o({
        id: 'out-b1b',
        name: 'Edge and field gaps set',
        requirement:
          'Panel-to-panel and panel-to-wall gaps equal the selected print value (typically 1/8 in) within +/-1/32 in along every joint measured.',
        qualityChecks:
          'Dimensional / flatness measurement: check gaps with a 1/8 in spacer or feeler at mid-span of each joint and at corners.',
      }),
      o({
        id: 'out-b1-stag',
        name: 'Backer joints staggered off subfloor',
        requirement:
          'Backer end joints are offset >=16 in from subfloor end joints (or one full joist bay) so fasteners do not stack on the same unsupported line.',
        qualityChecks:
          'Visual inspection: mark subfloor joints before setting backer; verify offset at every backer end joint before fastening.',
      }),
    ],
  },
  '5068e3a2-862e-4aff-a649-f1422bd55a04': {
    title: 'Fasten backer to subfloor',
    step_type: 'scaled',
    outputs: [
      o({
        id: 'out-b2a',
        name: 'Fastener grid complete',
        requirement:
          'Fastener type, field spacing, and edge distance match the panel print; heads are flush and not broken through the face; missing fasteners = 0 in a sampled 4 sq ft patch.',
        qualityChecks:
          'Sample / frequency check: count fasteners in one 2 ft x 2 ft patch per panel against the printed schedule; reject any under-count or proud/broken head.',
      }),
      o({
        id: 'out-b2b',
        name: 'Panel plane ready for tile',
        requirement:
          'Fastened backer meets the same flatness limit as the substrate for the tile size (1/8 in in 10 ft and 1/16 in in 2 ft when any tile edge >=15 in; otherwise 1/4 in in 10 ft and 1/16 in in 1 ft).',
        qualityChecks:
          'Dimensional / flatness measurement: straightedge across panel centers and seams after fastening; log max gap.',
      }),
    ],
  },
  '5c1f80b0-1f80-4bd9-bcab-1c5d4d82f5b0': {
    title: 'Tape or mesh seams and embed',
    step_type: 'scaled',
    outputs: [
      o({
        id: 'out-tb-seal',
        name: 'Backer seams taped continuous',
        requirement:
          'Every panel joint carries alkali-resistant tape centered on the joint, fully embedded in polymer-modified mortar, continuous end-to-end with no skipped gaps.',
        qualityChecks:
          'Visual inspection: inspect 100% of seam length; reject any un-taped segment longer than 1 in or tape not centered +/-1/2 in on the joint.',
      }),
      o({
        id: 'out-b3b',
        name: 'Seam plane flush with panel',
        requirement:
          'Embedded seams are feathered flush; a 2 ft straightedge across the seam shows <=1/32 in shoulder relative to the panel face.',
        qualityChecks:
          'Dimensional / flatness measurement: straightedge across 3 seams per room; feeler-gauge any shoulder; skim high spots before tile.',
      }),
    ],
  },
  '3e6029b2-5bcc-4e4a-80dc-ba8d4cb7d620': {
    title: 'Layout and reference lines',
    step_type: 'scaled',
    outputs: [
      o({
        id: 'out-i1a',
        name: 'Balanced cut plan on floor',
        type: 'none',
        requirement:
          'Start line and cut sizes are chalked so first-seen walls get cuts >= half tile (or the stricter plan minimum); selected joint width and EJ171 soft-joint lines are marked on the substrate.',
        qualityChecks:
          'Dimensional / flatness measurement: dry-lay one full row with spacers; measure both end cuts; rewrite start line if either cut is under the half-tile / plan minimum.',
      }),
      o({
        id: 'out-i1b',
        name: 'Square reference lines snapped',
        type: 'major-aesthetics',
        requirement:
          'Primary and secondary reference lines are square within 1/8 in over 10 ft and parallel to the wall the room is read from within 1/8 in over 10 ft.',
        qualityChecks:
          'Dimensional / flatness measurement: 3-4-5 or laser square check at the origin; measure offset from the read wall at 0 and 10 ft.',
      }),
      o({
        id: 'out-lay-cut',
        name: 'Perimeter cuts meet half-tile min',
        type: 'major-aesthetics',
        requirement:
          'Every planned perimeter cut on a first-seen wall is >= half a tile in the short dimension, or meets the recorded layout minimum when that minimum is stricter.',
        qualityChecks:
          'Dimensional / flatness measurement: list cut sizes on the layout sketch; verify each first-seen wall cut before mortar.',
      }),
    ],
  },
  '1adef138-8919-4d07-aeaa-ea957ce3504f': {
    title: 'Cut tiles to layout',
    step_type: 'scaled',
    outputs: [
      o({
        id: 'out-i2a',
        name: 'Cuts dry-fit at joint width',
        type: 'none',
        requirement:
          'Every cut piece dry-fits in its location at the planned joint width (+/-1/16 in) without springing the neighboring tiles.',
        qualityChecks:
          'Sample / frequency check: dry-fit 100% of show-wall cuts and every L-cut / notch before setting that piece.',
      }),
      o({
        id: 'out-i2-chip',
        name: 'Cut edges within joint hide',
        type: 'major-aesthetics',
        requirement:
          'On show edges, glaze chips are smaller than the planned grout joint width and no chip catches a fingernail beyond that width; no through-crack in the piece.',
        qualityChecks:
          'Visual inspection: raking light on every show cut; fingernail pass along the cut edge; reject or recut pieces that catch beyond joint width.',
      }),
      o({
        id: 'out-i2-fit',
        name: 'Cut matches layout mark',
        type: 'major-aesthetics',
        requirement: 'Cut length and width are within 1/32 in of the layout mark for that piece.',
        qualityChecks:
          'Dimensional / flatness measurement: tape every cut against the mark before dry-fit; recut if outside 1/32 in.',
      }),
    ],
  },
  '4738a5a5-8caf-4185-afa6-b8e6711e005b': {
    title: 'Spread mortar and verify coverage',
    step_type: 'scaled',
    outputs: [
      o({
        id: 'out-i3a',
        name: 'Mortar mixed and slaked to spec',
        requirement:
          'Mortar is mixed at the data sheet ratio, slaked the published time, remixed, and used within pot life with no liquid added after slake.',
        qualityChecks:
          'Sample / frequency check: verify water measure every bag; discard any batch that skins in the bucket or exceeds pot life.',
      }),
      o({
        id: 'out-ts-cov',
        name: 'Mortar contact area proven',
        requirement:
          'Average mortar contact >=80% on interior dry floors and >=95% in wet areas; >=85% within any single square foot; no void >2 sq in; corners and edges fully supported.',
        qualityChecks:
          'Sample / frequency check: lift the first tile of every batch and one additional tile per 50 sq ft; photograph the back; reset with fresh mortar if below limit.',
        referenceSpecification: 'ANSI A108.5',
      }),
      o({
        id: 'out-ts-class',
        name: 'Mortar class matched to tile',
        requirement:
          'Mortar class matches the tile and substrate: LHT / ANSI A118.15 (or manufacturer equivalent) when any edge is >15 in; otherwise the class named for the tile on the bag.',
        qualityChecks:
          'Visual inspection: confirm bag ANSI designation against tile size before first mix; quarantine wrong class bags from the set area.',
      }),
    ],
  },
  '876a00bb-c501-473d-8d47-e88c57fe3b71': {
    title: 'Set tile, beat-in, and check plane',
    step_type: 'scaled',
    outputs: [
      o({
        id: 'out-i4a',
        name: 'Tile set to layout and joints',
        type: 'major-aesthetics',
        requirement:
          'Joint width equals the planned spacer size within +/-1/16 in, never below 1/16 in; for running bond with any side >15 in, offset is <=33% unless the tile manufacturer allows more.',
        qualityChecks:
          'Dimensional / flatness measurement: measure 5 joints per 50 sq ft with a tape; verify offset on every other row for large-format running bond.',
      }),
      o({
        id: 'out-pl-lip',
        name: 'Lippage inside limit while plastic',
        type: 'major-aesthetics',
        requirement:
          'Lippage <=1/32 in plus measured tile warpage for joints from 1/16 in up to <1/4 in; <=1/16 in plus warpage for joints >=1/4 in. Correct while mortar is plastic.',
        qualityChecks:
          'Dimensional / flatness measurement: fingertip and straightedge on shared edges every 10-15 tiles; measure warpage on a dry tile from the lot before judging.',
        referenceSpecification: 'ANSI A108.02',
      }),
      o({
        id: 'out-pl-ej',
        name: 'EJ171 joints left open in bed',
        requirement:
          'Every marked EJ171 perimeter and field movement joint is free of thinset for the full joint width and continues as a soft joint through the set field.',
        qualityChecks:
          'Visual inspection: inspect 100% of marked soft-joint lines after setting; scrape any bridging thinset before cure.',
        referenceSpecification: 'TCNA EJ171',
      }),
    ],
  },
  '373adcbf-0a8c-42e9-9bcb-a5c100000005': {
    title: 'Install leveling clips and verify plane',
    step_type: 'scaled',
    outputs: [
      o({
        id: 'out-cl1a',
        name: 'Clips seated on shared edges',
        requirement:
          'Every shared edge in the Professional field carries clips at the spacing printed on the clip pack for this tile size; missing clip count = 0 on inspected edges.',
        qualityChecks:
          'Sample / frequency check: count clips on 10 consecutive shared edges per 50 sq ft against the pack spacing.',
      }),
      o({
        id: 'out-cl1b',
        name: 'Adjacent faces flush under tension',
        type: 'major-aesthetics',
        requirement:
          'After tension, lippage between clipped neighbors is <=1/32 in plus measured tile warpage for joints <1/4 in.',
        qualityChecks:
          'Dimensional / flatness measurement: check every clipped edge before mortar skins; re-tension or reset tiles that exceed the limit.',
      }),
      o({
        id: 'out-cl1c',
        name: 'Joint width held after tension',
        type: 'major-aesthetics',
        requirement:
          'After tension, joint width equals the planned spacer size within +/-1/16 in along clipped edges.',
        qualityChecks:
          'Dimensional / flatness measurement: measure 5 clipped joints per 50 sq ft after tension; release and reset if squeezed beyond +/-1/16 in.',
      }),
    ],
  },
  '373adcbf-0a8c-42e9-9bcb-a5c100000001': {
    title: 'Inspect set tile before cure',
    step_type: 'quality_control_scaled',
    outputs: [
      o({
        id: 'out-qc1a',
        name: 'Field inside lippage and flatness',
        type: 'major-aesthetics',
        requirement:
          'Lippage <=1/32 in + measured warpage for joints <1/4 in (<=1/16 in + warpage for joints >=1/4 in). Field flatness matches the substrate limit for the tile size. All checks while mortar is plastic.',
        qualityChecks:
          'Dimensional / flatness measurement: 4 ft straightedge on both diagonals and along each wall; fingertip on every other shared edge in a 10-tile sample per 50 sq ft.',
      }),
      o({
        id: 'out-qc1b',
        name: 'Coverage sample meets ANSI limits',
        type: 'none',
        requirement:
          'Lift samples show average contact >=80% dry / >=95% wet, >=85% in any square foot, no void >2 sq in, corners supported; photo and location logged for each lift.',
        qualityChecks:
          'Sample / frequency check: lift 1 tile per 50 sq ft plus any suspect area; photograph backs; reset below-limit tiles before skin-over.',
      }),
      o({
        id: 'out-qc1c',
        name: 'Corrections done while plastic',
        requirement:
          'Every lippage, joint, coverage, or EJ171 failure found in this inspection is corrected and re-verified before the mortar open window closes.',
        qualityChecks:
          'Short functional check: maintain a punch-list; each item marked corrected with time stamp before open time expires.',
      }),
    ],
  },
  '373adcbf-0a8c-42e9-9bcb-a5c100000002': {
    title: 'Cure thinset before grouting',
    step_type: 'prime',
    outputs: [
      o({
        id: 'out-pg-cure',
        name: 'Thinset cure window complete',
        requirement:
          'Logged elapsed hours since the last tile was set are >= the selected mortar data-sheet cure-before-grout hours at the recorded ambient temperature (commonly 24 h at ~70 F; longer when cold or over impermeable assemblies).',
        qualityChecks:
          `${QC.hold}: record set-finish time, selected sheet hours, and room temperature; block access until elapsed hours meet the gate; spot tap-test for hollow tiles before opening joints.`,
      }),
    ],
  },
  '2e6fb34e-4d8e-4e8d-b503-dd8a6589263f': {
    title: 'Prepare joints for grout',
    step_type: 'scaled',
    outputs: [
      o({
        id: 'out-g1a',
        name: 'Joints clear to full depth',
        requirement:
          'Joints are clear of mortar to at least two-thirds of the tile thickness (or the grout sheet depth if stricter) along every joint that will be packed.',
        qualityChecks:
          'Sample / frequency check: probe depth with a spacer or knife every 5 ft of joint plus all perimeter runs; clean any shallow segment before mixing grout.',
      }),
      o({
        id: 'out-g1b',
        name: 'Joint surfaces dry and dust free',
        requirement:
          'Joints are free of dust and standing water; a white cloth wipe in the joint shows no transfer immediately before packing.',
        qualityChecks:
          'Visual inspection: vacuum 100% of joints; cloth wipe at 4 field locations plus each wet-area zone.',
      }),
    ],
  },
  '52a7055b-0031-4056-9d1c-ac137deb184a': {
    title: 'Pack grout and initial clean',
    step_type: 'scaled',
    outputs: [
      o({
        id: 'out-ag-pack',
        name: 'Joints packed full depth',
        requirement:
          'Every cementitious joint is packed full depth with no continuous voids and no pinholes at the tile edge; sample joints show solid fill when probed.',
        qualityChecks:
          'Sample / frequency check: after packing, probe 1 joint per 10 sq ft with a margin trowel tip; repack any void before cleanup hardens.',
      }),
      o({
        id: 'out-g2b',
        name: 'Bulk residue off the faces',
        type: 'major-aesthetics',
        requirement:
          'Bulk grout is struck off and the first sponge pass is completed inside the grout data-sheet cleanup window so only a light haze remains.',
        qualityChecks:
          'Visual inspection: time the cleanup window from first placement; reject any area where residue has stiffened on the face before the first sponge pass.',
      }),
      o({
        id: 'out-ag-ej',
        name: 'EJ171 joints kept free of grout',
        requirement:
          'Every marked EJ171 movement joint remains free of cement grout for the full planned width, ready for elastomeric sealant.',
        qualityChecks:
          'Visual inspection: inspect 100% of soft-joint lines before haze wash; remove any grout intrusion immediately.',
      }),
    ],
  },
  '6c1baa26-0fbc-405e-bcf2-e393d7224d7e': {
    title: 'Wash haze and tool joints',
    step_type: 'scaled',
    outputs: [
      o({
        id: 'out-g3a',
        name: 'Faces clean; joints uniform',
        type: 'major-aesthetics',
        requirement:
          'No cement film remains under raking light; a white cloth wipe on 3 zones per room shows no transfer; joint profile depth is consistent within +/-1/16 in across sampled joints.',
        qualityChecks:
          'Visual inspection: raking light across each wall-facing field; cloth wipe at entry, center, and far wall; joint depth check on 5 joints per room.',
      }),
    ],
  },
  '373adcbf-0a8c-42e9-9bcb-a5c100000003': {
    title: 'Cure grout before sealing',
    step_type: 'prime',
    outputs: [
      o({
        id: 'out-cg1a',
        name: 'Grout dry through joint depth',
        requirement:
          'Elapsed hours since final wash meet the selected grout cure-before-sealer window (commonly 48-72 h for cement grout). A 2-hour plastic-sheet test at 2 locations shows no condensation before sealing.',
        qualityChecks:
          `${QC.hold}: log wash-finish time and selected sheet hours; run plastic-sheet test overnight or >=2 h at center and near an exterior wall; do not seal if moisture appears.`,
      }),
    ],
  },
  '373adcbf-0a8c-42e9-9bcb-a5c100000004': {
    title: 'Apply grout sealer',
    step_type: 'scaled',
    outputs: [
      o({
        id: 'out-sl1a',
        name: 'Grout joints repel water',
        requirement:
          'Sealer is applied only if the grout sheet requires it, at the recorded coverage rate and coat count; after the recorded cure time, water drops bead on 5 sampled joints for >=2 minutes without darkening.',
        qualityChecks:
          'Short functional check: place 5 water drops on joints (entry, center, far wall, wet zone if any, random); reject and recoats if a joint darkens within 2 minutes.',
      }),
      o({
        id: 'out-sl1b',
        name: 'Tile faces free of sealer film',
        type: 'major-aesthetics',
        requirement:
          'Tile faces show no dried sealer film; a white cloth wipe on 3 face zones shows no residue and the tile slip/finish character is unchanged.',
        qualityChecks:
          'Visual inspection: raking light plus cloth wipe at entry, center, and far wall within the wipe window on the sealer sheet.',
      }),
    ],
  },
  '373adcbf-0a8c-42e9-9bcb-a5c100000006': {
    title: 'Final finish inspection',
    step_type: 'quality_control_scaled',
    outputs: [
      o({
        id: 'out-ff1a',
        name: 'Field passes raking-light plane',
        type: 'major-aesthetics',
        requirement:
          'Finished lippage stays <=1/32 in plus measured warpage for joints <1/4 in across inspected zones; no edge catches a credit card under raking light beyond that limit.',
        qualityChecks:
          'Dimensional / flatness measurement: raking light along each wall; credit-card / feeler check on 10 shared edges per 50 sq ft.',
      }),
      o({
        id: 'out-ff1b',
        name: 'Joints and cuts within tolerance',
        type: 'major-aesthetics',
        requirement:
          'Joint width taper over any 10 ft run is <=1/8 in; show-wall cut edges have no glaze chip that catches a fingernail beyond the grout joint width.',
        qualityChecks:
          'Dimensional / flatness measurement: measure joint width at start, mid, and end of each first-seen wall; fingernail pass on every show cut.',
      }),
      o({
        id: 'out-ff1c',
        name: 'Movement joints open and sealed',
        requirement:
          'Every EJ171-designated joint is free of cement grout and filled with the specified elastomeric sealant after cure, continuous wall-to-wall or as marked.',
        qualityChecks:
          'Visual inspection: inspect 100% of soft joints; probe for grout bridges; confirm sealant presence and tooling.',
      }),
      o({
        id: 'out-ff1d',
        name: 'Haze and sealer film cleared',
        type: 'none',
        requirement:
          'White cloth wipes at entry, center, and far wall show no cement or sealer transfer; no haze visible under raking light in those zones.',
        qualityChecks:
          'Visual inspection: cloth wipe three zones per room; raking-light scan of each zone before release.',
      }),
    ],
  },
};

const DROP = new Set([
  'out-m1b', // folded into out-ci-flat
  'out-ct1a', // folded into out-pg-cure
  'out-m3a',
  'out-m3b', // folded into out-mem-bond
  'out-fb-plane', // split into out-b2a / out-b2b
  'out-b3a', // folded into out-tb-seal
  'out-i2b', // folded into out-i2-chip
  'out-i3b', // folded into out-ts-cov
  'out-i4b', // folded into out-pl-lip
  'out-g2a', // folded into out-ag-pack
]);

function pfmeaFor(output, stepId, stepTitle) {
  const reqId = uuidFrom(`req:${output.id}`);
  const fmId = uuidFrom(`fm:${output.id}`);
  const effectId = uuidFrom(`effect:${output.id}`);
  const causeId = uuidFrom(`cause:${output.id}`);
  const prevId = uuidFrom(`prev:${output.id}`);
  const detId = uuidFrom(`det:${output.id}`);
  const actionId = uuidFrom(`action:${output.id}`);

  const severity = output.type === 'major-aesthetics' ? 7 : output.type === 'none' ? 6 : 8;
  // Keep High rare: only durability field failures that are hard to detect after cure
  const occurrence = /coverage|lippage|flatness|cure|EJ171|moisture|bond/i.test(output.name + output.requirement)
    ? 5
    : 3;
  const detection = /cure|coverage|void|moisture/i.test(output.requirement) ? 6 : 4;
  const isHigh = severity >= 9 && occurrence >= 4;

  const anti = `Not achieved: ${output.requirement}`;
  const effect =
    output.type === 'major-aesthetics'
      ? 'Visible defect that forces remake, discount, or ongoing dissatisfaction with the finished floor.'
      : 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.';

  const cause = `Process control missed the quantified gate for "${output.name}" during ${stepTitle}.`;
  const prevention = `Stop at the written limit for ${output.name}: ${output.qualityChecks.split(';')[0]}`;
  const detectionCtrl = output.qualityChecks;

  const action = isHigh
    ? `Change the method before continuing: quarantine the failed area, correct to the numeric gate (${output.requirement.slice(0, 120)}), and re-verify before the next square feet are placed.`
    : null;

  return {
    output_id: output.id,
    step_id: stepId,
    reqId,
    fmId,
    effectId,
    causeId,
    prevId,
    detId,
    actionId,
    requirement_text: output.requirement,
    failure_mode: anti.length > 500 ? anti.slice(0, 497) + '...' : anti,
    severity: isHigh ? 9 : severity,
    occurrence: isHigh ? occurrence : occurrence,
    detection,
    effect,
    cause,
    prevention,
    detectionCtrl,
    action,
    implicated_item_kind: 'output',
    implicated_item_id: output.id,
  };
}

const allPfmea = [];
for (const [stepId, step] of Object.entries(STEPS)) {
  step.outputs.forEach((out, idx) => {
    allPfmea.push({ ...pfmeaFor(out, stepId, step.title), display_order: idx + 1 });
  });
}

// Force High on a few critical durability lines with method-changing actions
for (const p of allPfmea) {
  if (['out-ts-cov', 'out-pl-lip', 'out-ci-flat', 'out-mem-bond', 'out-pg-cure'].includes(p.output_id)) {
    p.severity = 9;
    p.occurrence = 5;
    p.detection = 6;
    p.action =
      p.action ||
      `Change the method: stop setting, correct to the numeric gate for ${p.output_id}, and re-verify before continuing the field.`;
  }
}

function writeDraft(suffix, body) {
  const file = path.join(OUT_DIR, `${TS}${suffix}.sql`);
  fs.writeFileSync(file, body.replace(/\r\n/g, '\n'), 'utf8');
  console.log('wrote', path.relative(ROOT, file), fs.statSync(file).size);
  return file;
}

// ---------------------------------------------------------------------------
// Inventory artifact
// ---------------------------------------------------------------------------
{
  const kept = [];
  for (const [stepId, step] of Object.entries(STEPS)) {
    for (const out of step.outputs) kept.push({ stepId, step: step.title, id: out.id, name: out.name });
  }
  const inv = {
    kept_count: kept.length,
    dropped: [...DROP],
    kept,
    pfmea_count: allPfmea.length,
  };
  const invPath = path.join(
    process.env.USERPROFILE || '',
    '.cursor/projects/c-Users-zackq-cursor-project-partner/agent-tools/tile_sp2_kept_map.json'
  );
  fs.writeFileSync(invPath, JSON.stringify(inv, null, 2));
  console.log('inventory', inv.kept_count, 'kept,', inv.dropped.length, 'dropped,', inv.pfmea_count, 'pfmea');
}

// ---------------------------------------------------------------------------
// Step 3 outputs
// ---------------------------------------------------------------------------
{
  const values = Object.entries(STEPS)
    .map(([stepId, step]) => `    (${sqlStr(stepId)}::uuid, ${sqlJson(step.outputs)})`)
    .join(',\n');

  const body = `-- Step 3 second pass: quantified process outputs for Tile Flooring owned steps.
-- Consolidates duplicate outputs; QC outputs lead with Quality Control Methods catalog names.

DO $migration$
DECLARE
  v_project_id uuid;
  v_updated integer := 0;
  v_bad text;
  r record;
BEGIN
  ${projectResolve()}

  FOR r IN SELECT * FROM (VALUES
${values}
  ) AS v(step_id, outputs)
  LOOP
    UPDATE public.operation_steps os
    SET outputs = r.outputs, updated_at = now()
    FROM public.phase_operations po
    JOIN public.project_phases pp ON pp.id = po.phase_id
    WHERE os.id = r.step_id
      AND os.operation_id = po.id
      AND ${ownedFilter('pp')};

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Output update missed owned step %.', r.step_id;
    END IF;
    v_updated := v_updated + 1;
  END LOOP;

  IF v_updated <> ${Object.keys(STEPS).length} THEN
    RAISE EXCEPTION 'Expected ${Object.keys(STEPS).length} output updates, got %.', v_updated;
  END IF;

  SELECT string_agg(os.step_title || ':' || (o->>'id'), ' | ')
  INTO v_bad
  FROM public.operation_steps os
  JOIN public.phase_operations po ON po.id = os.operation_id
  JOIN public.project_phases pp ON pp.id = po.phase_id
  CROSS JOIN LATERAL jsonb_array_elements(os.outputs) o
  WHERE ${ownedFilter('pp')}
    AND os.step_type IN ('quality_control_scaled', 'quality_control_non_scaled')
    AND coalesce(o->>'qualityChecks', '') !~* '^(Visual inspection|Dimensional / flatness measurement|Sample / frequency check|Short functional check|Hold / soak / flood / pressure test)';

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'QC outputs missing catalog method prefix: %', v_bad;
  END IF;

  RAISE NOTICE 'Tile Flooring step 3 output limits applied to % steps.', v_updated;
END
$migration$;
`;
  writeDraft('00_tile-flooring_step3_output_limits', body);
}

// ---------------------------------------------------------------------------
// Step 9 requirements
// ---------------------------------------------------------------------------
{
  const values = allPfmea
    .map(
      (p) =>
        `    (${sqlStr(p.reqId)}::uuid, ${sqlStr(p.step_id)}::uuid, ${sqlStr(p.output_id)}, ${sqlStr(p.requirement_text)}, ${sqlNum(p.display_order)})`
    )
    .join(',\n');

  const dropList = [...DROP].map((id) => sqlStr(id)).join(', ');

  const body = `-- Step 9 requirements second pass: 1:1 with kept outputs; mirrored limits; orphan cleanup.

DO $migration$
DECLARE
  v_project_id uuid;
  v_count integer;
  r record;
BEGIN
  ${projectResolve()}

  -- Replace owned-step quality requirements so deterministic ids win over legacy
  -- (operation_step_id, output_id) uniqueness. Cascade clears old FM chains.
  DELETE FROM public.pfmea_requirements req
  WHERE req.project_id = v_project_id
    AND EXISTS (
      SELECT 1
      FROM public.operation_steps os
      JOIN public.phase_operations po ON po.id = os.operation_id
      JOIN public.project_phases pp ON pp.id = po.phase_id
      WHERE os.id = req.operation_step_id
        AND ${ownedFilter('pp')}
    );

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RAISE NOTICE 'Cleared % owned-step PFMEA requirements before second-pass insert.', v_count;

  INSERT INTO public.pfmea_requirements (
    id, project_id, operation_step_id, output_id, requirement_text, display_order
  )
  SELECT
    v.id, v_project_id, v.operation_step_id, v.output_id, v.requirement_text, v.display_order
  FROM (VALUES
${values}
  ) AS v(id, operation_step_id, output_id, requirement_text, display_order);

  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> ${allPfmea.length} THEN
    RAISE EXCEPTION 'Expected % PFMEA requirements inserted, got %.', ${allPfmea.length}, v_count;
  END IF;

  RAISE NOTICE 'Tile Flooring step 9 requirements inserted (% kept outputs). Dropped output ids purged: %.', ${allPfmea.length}, ${sqlStr([...DROP].join(','))};
END
$migration$;
`;
  writeDraft('01_tile-flooring_step9_requirements', body);
}

// ---------------------------------------------------------------------------
// Step 9 failure chain
// ---------------------------------------------------------------------------
{
  const fmValues = allPfmea
    .map(
      (p) =>
        `    (${sqlStr(p.fmId)}::uuid, ${sqlStr(p.step_id)}::uuid, ${sqlStr(p.reqId)}::uuid, ${sqlStr(p.failure_mode)}, ${sqlNum(p.severity)})`
    )
    .join(',\n');
  const effectValues = allPfmea
    .map(
      (p) =>
        `    (${sqlStr(p.effectId)}::uuid, ${sqlStr(p.fmId)}::uuid, ${sqlStr(p.effect)}, ${sqlNum(p.severity)})`
    )
    .join(',\n');
  const causeValues = allPfmea
    .map(
      (p) =>
        `    (${sqlStr(p.causeId)}::uuid, ${sqlStr(p.fmId)}::uuid, ${sqlStr(p.cause)}, ${sqlNum(p.occurrence)}, 'process_design'::text, ${sqlStr(p.implicated_item_kind)}, ${sqlStr(p.implicated_item_id)})`
    )
    .join(',\n');
  const prevValues = allPfmea
    .map(
      (p) =>
        `    (${sqlStr(p.prevId)}::uuid, ${sqlStr(p.fmId)}::uuid, ${sqlStr(p.causeId)}::uuid, 'prevention', ${sqlStr(p.prevention)}, NULL::integer, 'procedural')`
    )
    .join(',\n');
  const detValues = allPfmea
    .map(
      (p) =>
        `    (${sqlStr(p.detId)}::uuid, ${sqlStr(p.fmId)}::uuid, ${sqlStr(p.causeId)}::uuid, 'detection', ${sqlStr(p.detectionCtrl)}, ${sqlNum(p.detection)}, NULL)`
    )
    .join(',\n');
  const actionValues = allPfmea
    .filter((p) => p.action)
    .map(
      (p) =>
        `    (${sqlStr(p.actionId)}::uuid, ${sqlStr(p.fmId)}::uuid, ${sqlStr(p.action)}, 'Installer', NULL, 'open', NULL)`
    )
    .join(',\n');

  const body = `-- Step 9 failure-mode chain second pass for Tile Flooring kept outputs.

DO $migration$
DECLARE
  v_project_id uuid;
  v_count integer;
  r record;
BEGIN
  ${projectResolve()}

  FOR r IN SELECT * FROM (VALUES
${fmValues}
  ) AS v(id, operation_step_id, requirement_id, failure_mode, severity_score)
  LOOP
    INSERT INTO public.pfmea_failure_modes (
      id, project_id, operation_step_id, requirement_id, failure_mode, severity_score
    ) VALUES (
      r.id, v_project_id, r.operation_step_id, r.requirement_id, r.failure_mode, r.severity_score
    )
    ON CONFLICT (id) DO UPDATE SET
      project_id = EXCLUDED.project_id,
      operation_step_id = EXCLUDED.operation_step_id,
      requirement_id = EXCLUDED.requirement_id,
      failure_mode = EXCLUDED.failure_mode,
      severity_score = EXCLUDED.severity_score,
      updated_at = now();
  END LOOP;

  -- Remove legacy FMs for our requirements that are not the deterministic FM id.
  DELETE FROM public.pfmea_failure_modes fm
  WHERE fm.project_id = v_project_id
    AND fm.requirement_id IN (${allPfmea.map((p) => sqlStr(p.reqId) + '::uuid').join(', ')})
    AND fm.id NOT IN (${allPfmea.map((p) => sqlStr(p.fmId) + '::uuid').join(', ')});

  FOR r IN SELECT * FROM (VALUES
${effectValues}
  ) AS v(id, failure_mode_id, effect_description, severity_score)
  LOOP
    INSERT INTO public.pfmea_potential_effects (id, failure_mode_id, effect_description, severity_score)
    VALUES (r.id, r.failure_mode_id, r.effect_description, r.severity_score)
    ON CONFLICT (id) DO UPDATE SET
      failure_mode_id = EXCLUDED.failure_mode_id,
      effect_description = EXCLUDED.effect_description,
      severity_score = EXCLUDED.severity_score,
      updated_at = now();
  END LOOP;

  FOR r IN SELECT * FROM (VALUES
${causeValues}
  ) AS v(id, failure_mode_id, cause_description, occurrence_score, occurrence_driver, implicated_item_kind, implicated_item_id)
  LOOP
    INSERT INTO public.pfmea_potential_causes (
      id, failure_mode_id, cause_description, occurrence_score, occurrence_driver, implicated_item_kind, implicated_item_id
    ) VALUES (
      r.id, r.failure_mode_id, r.cause_description, r.occurrence_score, r.occurrence_driver,
      r.implicated_item_kind::public.risk_item_kind, r.implicated_item_id
    )
    ON CONFLICT (id) DO UPDATE SET
      failure_mode_id = EXCLUDED.failure_mode_id,
      cause_description = EXCLUDED.cause_description,
      occurrence_score = EXCLUDED.occurrence_score,
      occurrence_driver = EXCLUDED.occurrence_driver,
      implicated_item_kind = EXCLUDED.implicated_item_kind,
      implicated_item_id = EXCLUDED.implicated_item_id,
      updated_at = now();
  END LOOP;

  FOR r IN SELECT * FROM (VALUES
${prevValues}
  ) AS v(id, failure_mode_id, cause_id, control_type, control_description, detection_score, control_strength)
  LOOP
    INSERT INTO public.pfmea_controls (
      id, failure_mode_id, cause_id, control_type, control_description, detection_score, control_strength
    ) VALUES (
      r.id, r.failure_mode_id, r.cause_id, r.control_type, r.control_description, r.detection_score, r.control_strength
    )
    ON CONFLICT (id) DO UPDATE SET
      failure_mode_id = EXCLUDED.failure_mode_id,
      cause_id = EXCLUDED.cause_id,
      control_type = EXCLUDED.control_type,
      control_description = EXCLUDED.control_description,
      detection_score = EXCLUDED.detection_score,
      control_strength = EXCLUDED.control_strength,
      updated_at = now();
  END LOOP;

  FOR r IN SELECT * FROM (VALUES
${detValues}
  ) AS v(id, failure_mode_id, cause_id, control_type, control_description, detection_score, control_strength)
  LOOP
    INSERT INTO public.pfmea_controls (
      id, failure_mode_id, cause_id, control_type, control_description, detection_score, control_strength
    ) VALUES (
      r.id, r.failure_mode_id, r.cause_id, r.control_type, r.control_description, r.detection_score, r.control_strength
    )
    ON CONFLICT (id) DO UPDATE SET
      failure_mode_id = EXCLUDED.failure_mode_id,
      cause_id = EXCLUDED.cause_id,
      control_type = EXCLUDED.control_type,
      control_description = EXCLUDED.control_description,
      detection_score = EXCLUDED.detection_score,
      control_strength = EXCLUDED.control_strength,
      updated_at = now();
  END LOOP;

${
  actionValues
    ? `  FOR r IN SELECT * FROM (VALUES
${actionValues}
  ) AS v(id, failure_mode_id, recommended_action, responsible_person, target_completion_date, status, completion_notes)
  LOOP
    INSERT INTO public.pfmea_action_items (
      id, failure_mode_id, recommended_action, responsible_person, target_completion_date, status, completion_notes
    ) VALUES (
      r.id, r.failure_mode_id, r.recommended_action, r.responsible_person, r.target_completion_date, r.status, r.completion_notes
    )
    ON CONFLICT (id) DO UPDATE SET
      failure_mode_id = EXCLUDED.failure_mode_id,
      recommended_action = EXCLUDED.recommended_action,
      responsible_person = EXCLUDED.responsible_person,
      target_completion_date = EXCLUDED.target_completion_date,
      status = EXCLUDED.status,
      completion_notes = EXCLUDED.completion_notes,
      updated_at = now();
  END LOOP;`
    : ''
}

  SELECT count(*)::integer INTO v_count
  FROM public.pfmea_failure_modes
  WHERE project_id = v_project_id
    AND id IN (${allPfmea.map((p) => sqlStr(p.fmId) + '::uuid').join(', ')});

  IF v_count <> ${allPfmea.length} THEN
    RAISE EXCEPTION 'Expected % deterministic failure modes, found %.', ${allPfmea.length}, v_count;
  END IF;

  RAISE NOTICE 'Tile Flooring step 9 FM chain upserted for % outputs.', v_count;
END
$migration$;
`;
  writeDraft('02_tile-flooring_step9_failure_modes', body);
}

// ---------------------------------------------------------------------------
// Closing audit
// ---------------------------------------------------------------------------
{
  const body = `-- Closing audit: Tile Flooring outputs + PFMEA second pass.

DO $migration$
DECLARE
  v_project_id uuid;
  v_gaps text[] := ARRAY[]::text[];
  v_row record;
  v_out_n integer;
  v_req_n integer;
BEGIN
  ${projectResolve()}

  -- Every owned output has a requirement
  FOR v_row IN
    SELECT os.step_title, o->>'id' AS output_id, o->>'name' AS output_name,
           o->>'requirement' AS requirement, o->>'qualityChecks' AS qchecks,
           os.step_type
    FROM public.operation_steps os
    JOIN public.phase_operations po ON po.id = os.operation_id
    JOIN public.project_phases pp ON pp.id = po.phase_id
    CROSS JOIN LATERAL jsonb_array_elements(os.outputs) o
    WHERE ${ownedFilter('pp')}
  LOOP
    IF v_row.requirement IS NULL OR btrim(v_row.requirement) = '' THEN
      v_gaps := array_append(v_gaps, format('%s / %s: empty requirement', v_row.step_title, v_row.output_id));
    END IF;
    IF v_row.step_type IN ('quality_control_scaled', 'quality_control_non_scaled')
       AND coalesce(v_row.qchecks, '') !~* '^(Visual inspection|Dimensional / flatness measurement|Sample / frequency check|Short functional check|Hold / soak / flood / pressure test)' THEN
      v_gaps := array_append(v_gaps, format('%s / %s: QC qualityChecks missing catalog method', v_row.step_title, v_row.output_id));
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.pfmea_requirements req
      WHERE req.project_id = v_project_id
        AND req.operation_step_id IN (
          SELECT os2.id FROM public.operation_steps os2 WHERE os2.id IN (
            SELECT os3.id FROM public.operation_steps os3
            JOIN public.phase_operations po3 ON po3.id = os3.operation_id
            JOIN public.project_phases pp3 ON pp3.id = po3.phase_id
            WHERE ${ownedFilter('pp3')} AND os3.step_title = v_row.step_title
          )
        )
        AND req.output_id = v_row.output_id
    ) THEN
      -- simpler: match by output_id alone on project
      IF NOT EXISTS (
        SELECT 1 FROM public.pfmea_requirements req
        WHERE req.project_id = v_project_id AND req.output_id = v_row.output_id
      ) THEN
        v_gaps := array_append(v_gaps, format('%s / %s: no PFMEA requirement', v_row.step_title, v_row.output_id));
      END IF;
    END IF;
  END LOOP;

  -- Orphan requirements
  FOR v_row IN
    SELECT req.output_id, os.step_title
    FROM public.pfmea_requirements req
    JOIN public.operation_steps os ON os.id = req.operation_step_id
    WHERE req.project_id = v_project_id
      AND req.output_id IS NOT NULL
      AND jsonb_typeof(os.outputs) = 'array'
      AND NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(os.outputs) o WHERE o->>'id' = req.output_id
      )
  LOOP
    v_gaps := array_append(v_gaps, format('%s: requirement orphan output %s', v_row.step_title, v_row.output_id));
  END LOOP;

  -- Chain completeness for owned requirements
  FOR v_row IN
    SELECT req.id AS req_id, req.output_id, os.step_title
    FROM public.pfmea_requirements req
    JOIN public.operation_steps os ON os.id = req.operation_step_id
    JOIN public.phase_operations po ON po.id = os.operation_id
    JOIN public.project_phases pp ON pp.id = po.phase_id
    WHERE req.project_id = v_project_id AND ${ownedFilter('pp')}
  LOOP
    IF NOT EXISTS (SELECT 1 FROM public.pfmea_failure_modes fm WHERE fm.requirement_id = v_row.req_id) THEN
      v_gaps := array_append(v_gaps, format('%s / %s: requirement has no failure mode', v_row.step_title, v_row.output_id));
      CONTINUE;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.pfmea_failure_modes fm
      JOIN public.pfmea_potential_effects e ON e.failure_mode_id = fm.id
      WHERE fm.requirement_id = v_row.req_id
    ) THEN
      v_gaps := array_append(v_gaps, format('%s / %s: FM missing effect', v_row.step_title, v_row.output_id));
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.pfmea_failure_modes fm
      JOIN public.pfmea_potential_causes c ON c.failure_mode_id = fm.id
      WHERE fm.requirement_id = v_row.req_id
    ) THEN
      v_gaps := array_append(v_gaps, format('%s / %s: FM missing cause', v_row.step_title, v_row.output_id));
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.pfmea_failure_modes fm
      JOIN public.pfmea_controls ctl ON ctl.failure_mode_id = fm.id AND ctl.control_type = 'prevention'
      WHERE fm.requirement_id = v_row.req_id
    ) THEN
      v_gaps := array_append(v_gaps, format('%s / %s: FM missing prevention control', v_row.step_title, v_row.output_id));
    END IF;
  END LOOP;

  -- High lines need action items (S>=9 and O>=4 on quality table)
  FOR v_row IN
    SELECT fm.id AS fm_id, os.step_title, req.output_id, fm.severity_score, c.occurrence_score
    FROM public.pfmea_failure_modes fm
    JOIN public.pfmea_requirements req ON req.id = fm.requirement_id
    JOIN public.operation_steps os ON os.id = fm.operation_step_id
    JOIN public.phase_operations po ON po.id = os.operation_id
    JOIN public.project_phases pp ON pp.id = po.phase_id
    JOIN public.pfmea_potential_causes c ON c.failure_mode_id = fm.id
    WHERE fm.project_id = v_project_id AND ${ownedFilter('pp')}
      AND fm.severity_score >= 9 AND c.occurrence_score >= 4
  LOOP
    IF NOT EXISTS (SELECT 1 FROM public.pfmea_action_items a WHERE a.failure_mode_id = v_row.fm_id) THEN
      v_gaps := array_append(v_gaps, format('%s / %s: High FM missing action item', v_row.step_title, v_row.output_id));
    END IF;
  END LOOP;

  SELECT
    (SELECT count(*) FROM public.operation_steps os
      JOIN public.phase_operations po ON po.id = os.operation_id
      JOIN public.project_phases pp ON pp.id = po.phase_id
      CROSS JOIN LATERAL jsonb_array_elements(os.outputs) o
      WHERE ${ownedFilter('pp')}),
    (SELECT count(*) FROM public.pfmea_requirements req
      JOIN public.operation_steps os ON os.id = req.operation_step_id
      JOIN public.phase_operations po ON po.id = os.operation_id
      JOIN public.project_phases pp ON pp.id = po.phase_id
      WHERE req.project_id = v_project_id AND ${ownedFilter('pp')})
  INTO v_out_n, v_req_n;

  IF v_out_n <> v_req_n THEN
    v_gaps := array_append(v_gaps, format('output/requirement count mismatch: outputs=%s requirements=%s', v_out_n, v_req_n));
  END IF;

  IF array_length(v_gaps, 1) IS NOT NULL THEN
    RAISE EXCEPTION E'Tile Flooring outputs/PFMEA second pass failed:\\n  %', array_to_string(v_gaps, E'\\n  ');
  END IF;

  RAISE NOTICE 'Tile Flooring outputs/PFMEA second pass audit passed (% outputs, % requirements).', v_out_n, v_req_n;
END
$migration$;
`;
  writeDraft('03_tile-flooring_pfmea_second_pass_audit', body);
}

if (doBundle) {
  const drafts = fs
    .readdirSync(OUT_DIR)
    .filter((f) => f.startsWith(TS) && f.includes('tile-flooring_') && !f.includes('_bundle.sql'))
    .sort();
  const parts = drafts.map((f) => {
    const text = fs.readFileSync(path.join(OUT_DIR, f), 'utf8');
    return `-- ##########################################################################\n-- FROM ${f}\n-- ##########################################################################\n\n${text.trim()}\n`;
  });
  const bundleName = `${TS}99_tile-flooring_outputs_pfmea_second_pass_bundle.sql`;
  const header = `-- Tile Flooring Installation outputs + PFMEA quality second pass.
-- Pass A: quantified process outputs (duplicates consolidated, QC catalog methods).
-- Pass B: 1:1 PFMEA requirements mirrored from outputs + FM chains + High actions.
-- ASCII only. No em dashes. Project ${PROJECT_ID}.

`;
  fs.writeFileSync(path.join(OUT_DIR, bundleName), header + parts.join('\n'), 'utf8');
  for (const f of drafts) fs.unlinkSync(path.join(OUT_DIR, f));
  console.log('bundled', bundleName, fs.statSync(path.join(OUT_DIR, bundleName)).size);
}
