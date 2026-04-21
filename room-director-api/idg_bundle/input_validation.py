from colormath.color_objects import LabColor, sRGBColor
from colormath.color_conversions import convert_color
import math

def validate_inputs(target_color, budget, brightness_target=None, color_ratio_target=None):
    """
    验证输入的目标颜色和预算范围的合法性。
    可选参数验证亮度目标和颜色比例目标。

    Parameters:
    - target_color: LabColor instance, the target color for optimization.
    - budget: Tuple (min_budget, max_budget), the budget range.
    - brightness_target: Dict {"dark": float, "neutral": float, "bright": float}, optional.
    - color_ratio_target: Dict {"black": float, "white": float, "gray": float}, optional.

    Raises:
    - ValueError: If any input is invalid.
    """
    if target_color is not None and not isinstance(target_color, LabColor):
        raise ValueError("Target color must be a LabColor instance.")

    if not (isinstance(budget, tuple) and len(budget) == 2 and all(isinstance(b, (int, float)) for b in budget)):
        raise ValueError("Budget must be a tuple of two numbers (min_budget, max_budget).")

    if budget[0] < 0 or budget[1] < budget[0]:
        raise ValueError("Budget values must be non-negative and min_budget <= max_budget.")

    if brightness_target:
        if not isinstance(brightness_target, dict):
            raise ValueError("Brightness target must be a dictionary with keys 'dark', 'neutral', 'bright'.")

        required_keys = {"dark", "neutral", "bright"}
        if not required_keys.issubset(brightness_target.keys()):
            raise ValueError(f"Brightness target must include keys: {required_keys}.")

        if not all(isinstance(v, (int, float)) and 0 <= v <= 1 for v in brightness_target.values()):
            raise ValueError("Brightness target values must be floats between 0 and 1.")

        if not math.isclose(sum(brightness_target.values()), 1.0):
            raise ValueError("The sum of brightness target values must equal 1.")

    if color_ratio_target:
        if not isinstance(color_ratio_target, dict):
            raise ValueError("Color ratio target must be a dictionary with keys 'black', 'white', 'gray'.")

        required_keys = {"black", "white", "gray"}
        if not required_keys.issubset(color_ratio_target.keys()):
            raise ValueError(f"Color ratio target must include keys: {required_keys}.")

        if not all(isinstance(v, (int, float)) and 0 <= v <= 1 for v in color_ratio_target.values()):
            raise ValueError("Color ratio target values must be floats between 0 and 1.")

        if not math.isclose(sum(color_ratio_target.values()), 1.0):
            raise ValueError("The sum of color ratio target values must equal 1.")

def validate_user_preferences(user_preferences):
    """
    验证用户偏好的合法性。
    """
    if not isinstance(user_preferences, dict):
        raise ValueError("User preferences must be provided as a dictionary.")

    allowed_keys = {"color_priority", "budget_priority", "brightness_priority", "darkness_priority"}
    for key in user_preferences.keys():
        if key not in allowed_keys:
            raise ValueError(f"Invalid preference key: {key}. Allowed keys are: {allowed_keys}.")

    if not any(user_preferences.values()):
        raise ValueError("At least one preference (color, budget, or brightness) must be selected.")

    total_weight = sum(user_preferences.values())
    if not math.isclose(total_weight, 1.0):
        raise ValueError("Total weight of preferences must equal 1.0.")