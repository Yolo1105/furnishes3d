def validate_budget_input(prompt, min_value=None):
    try:
        budget = float(prompt)
        if budget >= 0:
            if min_value is not None and budget < min_value:
                print(f"Invalid value. Please enter a number greater than or equal to {min_value}.")
                return None  # Returning None if the value is less than the minimum
            else:
                return budget
        else:
            print("Invalid value. Please enter a positive number.")
            return None  # Returning None if the value is invalid
    except ValueError:
        print("Invalid input. Please enter a number.")
        return None  # Returning None if the input cannot be converted to a number


def validate_room_type(prompt, valid_options):
    room_type = prompt.lower()
    if room_type in valid_options:
        return room_type
    else:
        closest_match = get_closest_match(room_type, valid_options)
        print(f"Invalid value. Do you mean {closest_match}?")
        return None  # Returning None if the room type is not in the valid options

def validate_design_style(style_input):
    if style_input.lower() == "yes" or style_input.lower() == "no":
        return style_input.lower()
    else:
        print("Invalid input. Please enter only 'yes' or 'no'.")
        return None

def get_closest_match(input_value, valid_options):
    matches = [(option, sum(1 for a, b in zip(option, input_value) if a == b)) for option in valid_options]
    best_match = max(matches, key=lambda x: x[1])[0]
    return best_match.title()