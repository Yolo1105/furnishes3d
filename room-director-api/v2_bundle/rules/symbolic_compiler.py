from z3 import Real, Solver, And, Or, Not, Abs, sat
import json
from typing import Dict, List


class SymbolicCompiler:
    """
    将 rule_templates.json 中的 symbolic 规则模板编译为 Z3 逻辑表达式。
    支持规则：must_near, must_not_overlap, against_wall, align_rotation, ...
    """

    def __init__(self, rule_templates_path: str):
        with open(rule_templates_path, 'r', encoding='utf-8') as f:
            self.rule_templates = json.load(f)["rules"]
        self.solver = Solver()

    def compile_furniture_variables(self, furniture_list: List[str]) -> Dict[str, Dict[str, Real]]:
        """
        为每件家具构建 Z3 变量结构，例如：
        {
            'bed': {'x': x_bed, 'y': y_bed, 'theta': θ_bed},
            'desk': {'x': x_desk, ...}
        }
        """
        vars_dict = {}
        for name in furniture_list:
            vars_dict[name] = {
                "x": Real(f"x_{name}"),
                "y": Real(f"y_{name}"),
                "theta": Real(f"theta_{name}")
            }
        return vars_dict

    def compile_constraints(self, furniture_vars: Dict[str, Dict[str, Real]]) -> List:
        """
        遍历规则模板，将每条规则转为 Z3 表达式（z3.BoolRef）
        """
        constraints = []

        for rule in self.rule_templates:
            rule_type = rule["type"]
            src = rule.get("src") or rule.get("target")
            tgt = rule.get("target")

            if src not in furniture_vars:
                print(f"⚠️ Skipping rule — '{src}' not present in layout.")
                continue
            if tgt and tgt not in furniture_vars:
                print(f"⚠️ Skipping rule — '{tgt}' not present in layout.")
                continue

            x1 = furniture_vars[src]["x"]
            y1 = furniture_vars[src]["y"]

            if tgt:
                x2 = furniture_vars[tgt]["x"]
                y2 = furniture_vars[tgt]["y"]

            if rule_type == "must_near":
                max_dist = rule.get("max_distance", 2.0)
                dist_expr = (x1 - x2) ** 2 + (y1 - y2) ** 2
                constraints.append(dist_expr <= max_dist ** 2)

            elif rule_type == "must_not_overlap":
                min_dist = rule.get("min_distance", 1.0)
                dist_expr = (x1 - x2) ** 2 + (y1 - y2) ** 2
                constraints.append(dist_expr >= min_dist ** 2)

            elif rule_type == "against_wall":
                constraints.append(Or(x1 == 0, y1 == 0))

            elif rule_type == "align_rotation":
                θ = furniture_vars[src]["theta"]
                constraints.append(Or(θ == 0, θ == 3.1415))

            elif rule_type == "zone_match":
                # zone 区域匹配建议由 reward 处理
                continue

            elif rule_type == "min_aisle_width":
                # 建议作为 soft constraint 而非 Z3 强约束
                continue

            else:
                print(f"⚠️ Unknown symbolic rule type: {rule_type}")

        return constraints

    def check_feasibility(self, constraints: List) -> bool:
        """
        将编译后的 Z3 约束加入 solver，检查是否可满足。
        """
        self.solver.reset()
        for c in constraints:
            self.solver.add(c)
        return self.solver.check() == sat
