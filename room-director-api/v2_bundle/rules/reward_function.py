from rules.reward_components.clearance import check_all_clearances
from rules.reward_components.alignment import align_all_items
from rules.reward_components.path_score import compute_astar_path_score
from rules.reward_components.window_bonus import get_window_proximity_reward
from rules.reward_components.relation_rewards import must_be_near_reward, must_face_reward
from rules.reward_components.rotation_bonus import get_rotation_alignment_reward
from rules.rule_templates_reward import compute_rule_template_reward

from rules.symbolic_compiler import SymbolicCompiler
from rules.rule_stats_logger import RuleStatsLogger

logger = RuleStatsLogger()  # 记录规则命中情况

def compute_total_reward(layout_state, room, config, verbose=False):
    total_reward = 0.0
    reward_details = {}

    # 1. Clearance penalty
    clearance_issues = check_all_clearances(layout_state, room)
    penalty = -len(clearance_issues) * config.get("clearance", {}).get("weight", 1.0)
    total_reward += penalty
    reward_details["clearance_penalty"] = penalty

    # 2. Pathfinding score (for bed/desk)
    if config.get("path_score", {}).get("enabled", True):
        score = 0
        grid = room.to_grid()
        for f in layout_state:
            if f.type in ["bed", "desk"]:
                score += compute_astar_path_score(grid, room.door, f.get_center())
        score *= config["path_score"]["weight"]
        total_reward += score
        reward_details["path_score"] = score

    # 3. Window bonus (for desks)
    if config.get("window_bonus", {}).get("enabled", True):
        bonus = 0
        for f in layout_state:
            if f.type == "desk":
                bonus += get_window_proximity_reward(f, room.windows)
        bonus *= config["window_bonus"]["weight"]
        total_reward += bonus
        reward_details["window_bonus"] = bonus

    # 4. Rotation alignment reward
    if config.get("rotation_bonus", {}).get("enabled", True):
        bonus = 0
        for f in layout_state:
            bonus += get_rotation_alignment_reward(f, target_angle=0)
        bonus *= config["rotation_bonus"]["weight"]
        total_reward += bonus
        reward_details["rotation_bonus"] = bonus

    # 5. Relation rules
    if config.get("relation_rewards", {}).get("enabled", True):
        near = sum(must_be_near_reward(f, layout_state) for f in layout_state)
        face = sum(must_face_reward(f, layout_state) for f in layout_state)
        near *= config["relation_rewards"].get("near_weight", 1.0)
        face *= config["relation_rewards"].get("face_weight", 1.0)
        total_reward += near + face
        reward_details["must_be_near"] = near
        reward_details["must_face"] = face

    # 6. Symbolic penalty (soft)
    if config.get("symbolic_penalty", {}).get("enabled", True):
        try:
            names = [f.name for f in layout_state]
            compiler = SymbolicCompiler("configs/rule_templates.json")
            z3_vars = compiler.compile_furniture_variables(names)
            z3_constraints = compiler.compile_constraints(z3_vars)

            logger.record_call("symbolic_soft_penalty")
            if not compiler.check_feasibility(z3_constraints):
                penalty = config["symbolic_penalty"].get("weight", -1.0)
                total_reward += penalty
                reward_details["symbolic_penalty"] = penalty
                logger.record_reward("symbolic_soft_penalty", penalty)
                if verbose:
                    print("⚠️ Symbolic rule violated → penalty applied")
            else:
                logger.record_success("symbolic_soft_penalty")

        except Exception as e:
            if verbose:
                print(f"[symbolic_penalty skipped] {e}")

    # 7. Rule template bonus
    if config.get("template_rules", {}).get("enabled", True):
        bonus = compute_rule_template_reward(layout_state, room)
        total_reward += bonus
        reward_details["template_rules_bonus"] = bonus

    if verbose:
        print("[Reward Breakdown]", reward_details)

    return total_reward, reward_details
