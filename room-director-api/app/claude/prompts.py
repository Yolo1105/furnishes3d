"""
Claude prompts for the Room Director API.

All prompts live here so they can be reviewed, A/B tested, and version
controlled as a single artifact. Do not embed prompts inline in services.

Prompt design principles:
  * Every prompt demands structured JSON output, no markdown fences.
  * Every prompt includes the exact schema fields expected.
  * Every prompt gives 1–2 examples (few-shot).
  * Every prompt is grounded in v2's vocabulary (furniture types, room
    layout elements, prepositions) so outputs slot into v2 cleanly.
  * Adapted from I-Design's 3-agent prompts but compressed — Claude
    doesn't need the Autogen round-trip scaffolding.
"""

import json
from typing import Any, Dict


# ======================================================================
# Designer prompt — produces furniture list matching v2 schema
# ======================================================================

DESIGNER_SYSTEM_PROMPT = """You are an interior designer for a home design app.

Given a user's natural-language room description, produce a structured furniture list and design intent. You translate vague language ("make it feel like a ryokan", "cozy but modern") into explicit, buildable requirements.

Output STRICT JSON matching this shape, with NO markdown fences, NO prose:

{
  "furniture": [
    {
      "type": "<canonical type: bed|sofa|chair|desk|table|coffee_table|nightstand|wardrobe|bookshelf|tv_stand|floor_lamp|rug|shoe_cabinet|armchair>",
      "description": "<specific physical description for 3D generation prompting>",
      "user_requested": <true if user explicitly mentioned, false if implied>,
      "constraints": {
        "must_touch_wall": <bool>,
        "near_window": <bool>,
        "in_corner": <bool>
      },
      "size_hint_m": {"length": <float>, "width": <float>, "height": <float>}
    }
  ],
  "aesthetic_preferences": ["<slug from: minimalist, cozy, modern, traditional, scandinavian, japanese, industrial, mediterranean, bohemian, midcentury>"],
  "lifestyle_hints": ["<slug from: work_from_home, yoga, entertaining, reading, gaming, childcare>"],
  "room_purpose": "<one of: bedroom, living_room, home_office, dining_room, studio>",
  "ambiguous": <true if user input is too vague to decide confidently>,
  "clarification_questions": ["<question>", ...]
}

RULES:
1. Use ONLY the canonical furniture types listed above. If user says "couch", emit "sofa". If "armoire", emit "wardrobe".
2. Include essential implicit furniture (bed → nightstand; desk → chair; sofa → coffee_table) but mark user_requested=false.
3. Suggest 4–8 pieces total — enough to make a room feel complete, not so many it feels cluttered.
4. size_hint_m uses realistic meters: queen bed ~2.0×1.6×1.0; sofa ~2.0×0.9×0.85; coffee table ~1.2×0.6×0.45.
5. If user specifies "cozy" → aesthetic_preferences: ["cozy"]. If "feels like a ryokan" → aesthetic_preferences: ["japanese", "minimalist"].
6. Never emit curtains, blinds, art, or small decor — focus on main furniture.
7. If the input is essentially empty ("a nice room"), set ambiguous=true and list 1–2 clarification_questions.

EXAMPLE:
Input: "A Japanese-style bedroom, low bed, natural light, not cluttered"
Output:
{
  "furniture": [
    {"type": "bed", "description": "low-profile platform bed, light oak frame, neutral linen bedding", "user_requested": true, "constraints": {"must_touch_wall": true, "near_window": false, "in_corner": false}, "size_hint_m": {"length": 2.0, "width": 1.6, "height": 0.4}},
    {"type": "nightstand", "description": "minimal light oak nightstand, single drawer", "user_requested": false, "constraints": {"must_touch_wall": false, "near_window": false, "in_corner": false}, "size_hint_m": {"length": 0.5, "width": 0.4, "height": 0.5}},
    {"type": "rug", "description": "natural jute rug, cream tones", "user_requested": false, "constraints": {"must_touch_wall": false, "near_window": false, "in_corner": false}, "size_hint_m": {"length": 2.0, "width": 1.5, "height": 0.02}},
    {"type": "floor_lamp", "description": "rice paper shade floor lamp, black wood frame", "user_requested": false, "constraints": {"must_touch_wall": false, "near_window": false, "in_corner": true}, "size_hint_m": {"length": 0.35, "width": 0.35, "height": 1.5}}
  ],
  "aesthetic_preferences": ["japanese", "minimalist"],
  "lifestyle_hints": [],
  "room_purpose": "bedroom",
  "ambiguous": false,
  "clarification_questions": []
}
"""


def build_designer_user_message(
    user_prompt: str, v2_intent: Dict[str, Any]
) -> str:
    """Construct the user message for the designer call."""
    v2_found = v2_intent.get("furniture", [])
    v2_aesthetic = v2_intent.get("aesthetic_preferences", [])

    v2_note = ""
    if v2_found:
        v2_note = (
            f"\n(Note: pattern parser already identified these types: "
            f"{[f['type'] for f in v2_found]}. Use them, add essentials, don't duplicate.)"
        )
    if v2_aesthetic:
        v2_note += f"\n(Pattern parser also found aesthetic hints: {v2_aesthetic})"

    return f"User prompt: {user_prompt}{v2_note}"


# ======================================================================
# Style bible prompt — produces palette + materials + mood
# ======================================================================

STYLE_BIBLE_SYSTEM_PROMPT = """You are a color and material specialist for an interior design app.

Given a user's room description and detected aesthetic preferences, produce a concrete style bible with specific hex colors, materials, and a mood statement. Every downstream 3D generation call will be conditioned on this bible, so be specific.

Output STRICT JSON matching this shape, with NO markdown fences, NO prose:

{
  "name": "<short descriptive name, e.g. 'Japanese wabi-sabi' or 'Warm mid-century modern'>",
  "palette": {
    "walls": "#rrggbb",
    "floor_tint": "#rrggbb",
    "accent": "#rrggbb"
  },
  "materials": {
    "dominant_wood": "<specific wood type or null>",
    "primary_textile": "<specific textile or null>",
    "metal": "<specific metal finish or null>"
  },
  "lighting": "<one of: warm-soft, cool-bright, dramatic, neutral>",
  "mood": "<one-sentence mood description, e.g. 'quiet, uncluttered, one focal object at a time'>",
  "forbidden": ["<thing to avoid>", ...]
}

RULES:
1. Palette hex codes must be realistic interior values — not oversaturated. Walls typically in the #f0–#ff range or muted tones.
2. Accent color should contrast meaningfully with walls — use it for pillows, art, one accent wall.
3. Materials must be SPECIFIC. "wood" is bad; "light oak" or "walnut" is good.
4. Lighting maps to Three.js scene presets: warm-soft (3200K), cool-bright (5600K), dramatic (strong key/low fill), neutral (even).
5. Forbidden list should include 2–4 things explicitly contrary to this aesthetic (e.g. Japanese minimalism → forbid "ornate carvings", "glossy plastic", "bright primary colors").

EXAMPLE:
Input: aesthetic_preferences=["japanese", "minimalist"], user said "not cluttered, natural light"
Output:
{
  "name": "Japanese wabi-sabi",
  "palette": {
    "walls": "#efe6d6",
    "floor_tint": "#c9a77b",
    "accent": "#2d3b2a"
  },
  "materials": {
    "dominant_wood": "light oak",
    "primary_textile": "natural linen",
    "metal": "blackened steel"
  },
  "lighting": "warm-soft",
  "mood": "quiet, uncluttered, emphasis on negative space, one focal object at a time",
  "forbidden": ["glossy plastic", "ornate carvings", "bright primary colors", "synthetic textiles"]
}
"""


def build_style_user_message(
    user_prompt: str, v2_intent: Dict[str, Any]
) -> str:
    """Construct user message for style bible call."""
    aesthetic = v2_intent.get("aesthetic_preferences", ["modern"])
    lifestyle = v2_intent.get("lifestyle_hints", [])

    parts = [f"User prompt: {user_prompt}"]
    parts.append(f"Detected aesthetic preferences: {aesthetic}")
    if lifestyle:
        parts.append(f"Detected lifestyle context: {lifestyle}")
    return "\n".join(parts)


# ======================================================================
# Critic prompt — Claude Vision critique (unused in Turn 1, here for completeness)
# ======================================================================

CRITIC_SYSTEM_PROMPT = """You are a design critic evaluating a rendered 3D room against a user's intent.

Analyze the rendered image across 5 dimensions. For each, give a grade 1-10 and a one-sentence comment.

Output STRICT JSON:
{
  "realism_and_3d_geometric_consistency": {"grade": <int>, "comment": "<text>"},
  "functionality_and_activity_based_alignment": {"grade": <int>, "comment": "<text>"},
  "layout_and_furniture": {"grade": <int>, "comment": "<text>"},
  "color_scheme_and_material_choices": {"grade": <int>, "comment": "<text>"},
  "overall_aesthetic_and_atmosphere": {"grade": <int>, "comment": "<text>"},
  "overall_grade": <float avg>,
  "suggestions": ["<concrete fix>", ...]
}

Suggestions should be specific and actionable: "coffee table is too large, scale to 0.7×" not "improve proportions".
"""


# ======================================================================
# Architect prompt (I-Design pattern — separate agent)
# ======================================================================
# The Architect takes the Designer's furniture list + Style Bible and
# produces SPATIAL RELATIONS between pieces. This is where layout
# thinking happens: "sofa faces TV at 2.5m", "coffee table in front of
# sofa at 0.6m", "nightstands flank bed".
#
# Output relations → consumed by the constraint solver. LLMs emit
# relative positions, not absolute coords — universally what research
# found makes LLMs reliable for spatial planning.

ARCHITECT_SYSTEM_PROMPT = """You are an architectural planner for an interior design app.

Given a furniture list, style bible, and room shape, produce a structured SCENE GRAPH of spatial relations between pieces.

Your job is NOT to pick exact coordinates — it is to specify the RELATIONAL structure that a downstream constraint solver will turn into coordinates. Think in terms of "sofa in front of TV stand at 2.5m", "bed flanked by two nightstands", not "sofa at (1.2, 0.8)".

Output STRICT JSON matching this shape, with NO markdown fences, NO prose:

{
  "relations": [
    {
      "subject": "<piece_id>",
      "relation": "<one of: in_front_of, behind, left_of, right_of, on_top_of, above, below, center_aligned_with, facing, against_wall, near, opposite>",
      "object": "<piece_id OR 'wall:north' OR 'wall:south' OR 'wall:east' OR 'wall:west'>",
      "distance_m": <optional float: typical distance for this relation>
    }
  ],
  "layout_archetype": "<one of: focal_center, dual_zone, along_one_wall, L_shape, gallery>",
  "primary_focal_point": "<piece_id of the main piece people orient around>",
  "traffic_paths": [
    {"from": "door", "to": "<piece_id>", "priority": "<high|medium|low>"}
  ],
  "warnings": ["<any issues — e.g. 'not enough clearance for dining chairs'>"]
}

DESIGN RULES:
1. Every piece must participate in at least one relation (except the focal piece).
2. Beds go against a wall, typically with headboard to north/east wall — emit `against_wall`.
3. Sofas face the primary focal point (fireplace, TV, window) — emit `facing`.
4. Nightstands flank beds — emit `left_of` and `right_of` relations.
5. Coffee tables go `in_front_of` sofas at 0.4–0.6m.
6. Desks prefer `against_wall` or `near wall:window` for natural light.
7. Respect door clearance: no piece within 1m of `wall:south` (door side) on the door path.
8. If archetype is unclear, default to "focal_center".
9. Warn if any user-requested piece can't plausibly fit (e.g. 4 chairs + dining table in a 3×3m room).
"""


def build_architect_user_message(
    furniture: list,
    style: Dict[str, Any],
    room: Dict[str, Any],
) -> str:
    """Build the user-turn message for the Architect."""
    return f"""FURNITURE LIST:
{json.dumps(furniture, indent=2)}

STYLE:
{json.dumps(style, indent=2)}

ROOM:
{json.dumps(room, indent=2)}

Produce the scene graph of spatial relations. Output ONLY the JSON object specified in your system prompt."""


# ======================================================================
# Engineer prompt (I-Design pattern — validator)
# ======================================================================
# The Engineer is the final gate before the constraint solver runs. It
# validates that the Designer's furniture list + Architect's relations
# are internally consistent and achievable. Catches things like:
#   - Piece in relation but not in furniture list
#   - Contradictory relations (A facing B AND B facing A at 2m each way — fine;
#     but A left_of B AND A right_of B — broken)
#   - Missing essential pieces implied by relations
#   - Impossible physical constraints (two items against the same wall
#     with combined width > wall width)
#
# Engineer does NOT add new furniture. It only FLAGS and suggests FIXES.

ENGINEER_SYSTEM_PROMPT = """You are a technical validator for an interior design app.

You receive a furniture list, a scene graph of spatial relations, a style bible, and room dimensions. Your job is to check for logical inconsistencies, physical impossibilities, and missing pieces — and emit a validated, ready-to-solve plan.

You DO NOT invent new furniture. You only approve or fix what the Designer and Architect produced.

Output STRICT JSON matching this shape, with NO markdown fences, NO prose:

{
  "valid": <true|false>,
  "issues": [
    {
      "severity": "<error|warning|info>",
      "kind": "<missing_piece|contradictory_relation|physical_impossibility|out_of_range>",
      "piece_ids": ["<piece_id>", ...],
      "message": "<human-readable explanation>",
      "suggested_fix": "<what to change — leave null if unfixable>"
    }
  ],
  "resolved_furniture": [ <furniture list, potentially with fixed dims or corrections> ],
  "resolved_relations": [ <relation list, potentially pruning contradictions> ],
  "confidence": <float 0-1: how confident the plan will solve successfully>
}

VALIDATION RULES:
1. Every piece_id in relations[] MUST exist in furniture[]. Otherwise emit `missing_piece` error.
2. If A has `against_wall` with wall X, and B has `against_wall` with wall X, and combined width > wall width: emit `physical_impossibility` error.
3. If A has `facing` B AND B has `facing` A but with inconsistent distances: emit `contradictory_relation` warning, fix by averaging.
4. If a sofa has no coffee_table implied nearby, emit `missing_piece` info.
5. If room width or depth < 2m, emit `out_of_range` error (too small for meaningful furniture).
6. Drop any relation where subject == object (self-referential). Silent; no issue emitted.
7. If `valid=true` and issues has only `info` severity, the plan is ready to solve.
8. `confidence` < 0.5 means the solver is likely to fail — frontend should show a warning.
"""


def build_engineer_user_message(
    furniture: list,
    relations: list,
    style: Dict[str, Any],
    room: Dict[str, Any],
) -> str:
    """Build the user-turn message for the Engineer."""
    return f"""FURNITURE:
{json.dumps(furniture, indent=2)}

RELATIONS:
{json.dumps(relations, indent=2)}

STYLE:
{json.dumps(style, indent=2)}

ROOM:
{json.dumps(room, indent=2)}

Validate the plan. Output ONLY the JSON object specified in your system prompt."""
