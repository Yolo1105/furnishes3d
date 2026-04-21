import json
from rules.rule_stats_logger import RuleStatsLogger
from math import sqrt

logger = RuleStatsLogger()

def load_templates(path="configs/rule_templates.json"):
    with open(path, "r") as f:
        return json.load(f)

def compute_rule_template_reward(layout, room, rule_config_path="configs/rule_templates.json"):
    templates = load_templates(rule_config_path)
    total = 0.0

    for rule_name, rule in templates.items():
        rule_type = rule.get("type")
        rule_passed = False

        for f in layout:
            if rule_type != "any" and f.type != rule_type:
                continue

            if "min_wall_distance" in rule:
                min_dist = rule["min_wall_distance"]
                if f.x <= min_dist or f.y <= min_dist or \
                   f.x + f.width >= room.width - min_dist or \
                   f.y + f.height >= room.height - min_dist:
                    rule_passed = True

            if "max_window_distance" in rule:
                max_dist = rule["max_window_distance"]
                for wx, wy in room.windows:
                    cx, cy = f.get_center()
                    dist = sqrt((cx - wx) ** 2 + (cy - wy) ** 2)
                    if dist <= max_dist:
                        rule_passed = True

            if "min_distance" in rule:
                # aisle clearance between this and all others
                min_dist = rule["min_distance"]
                cx, cy = f.get_center()
                for g in layout:
                    if g.name == f.name:
                        continue
                    gx, gy = g.get_center()
                    dist = sqrt((cx - gx) ** 2 + (cy - gy) ** 2)
                    if dist >= min_dist:
                        rule_passed = True

        logger.record_call(rule_name)
        if rule_passed:
            logger.record_success(rule_name)
            logger.record_reward(rule_name, 1.0)
            total += 1.0

    return total
