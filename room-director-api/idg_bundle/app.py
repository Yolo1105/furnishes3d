from fastapi import FastAPI, Request, Form
from fastapi.responses import HTMLResponse
from fastapi.templating import Jinja2Templates
import uvicorn
from typing import Optional

from recommendation import recommend_furniture, format_recommendation_for_serialization
from fallback_mechanism import preprocess_furniture_data, fallback_mechanism
from gen_test import generate_test_scenario
from color_ranges import fallback_rgb_ranges  

from colormath.color_objects import sRGBColor, LabColor
from colormath.color_conversions import convert_color

app = FastAPI()
templates = Jinja2Templates(directory="templates")

MODE_NAMES = {
    "1": "Preference-only mode",
    "2": "Budget-only mode",
    "3": "Combined mode"
}

@app.get("/", response_class=HTMLResponse)
async def index(request: Request):
    color_categories = {
        key: {
            "category_name": value["color_category"],
            "colors": value["color_type"]
        }
        for key, value in fallback_rgb_ranges.items()
    }
    
    return templates.TemplateResponse("index.html", {
        "request": request,
        "color_categories": color_categories 
    })


@app.post("/recommend", response_class=HTMLResponse)
async def recommend(
    request: Request,
    room_type: str = Form(...),
    style: str = Form(...),
    choice: Optional[str] = Form(None),
    color_category: Optional[str] = Form(None),
    chosen_color: Optional[str] = Form(None),
    budget_max: Optional[str] = Form(None),
):
    if not choice:
        return templates.TemplateResponse("error.html", {"request": request, "detail": "Please select a recommendation mode."})

    default_budget = (2000, 5000)  
    budget = default_budget  

    if budget_max:
        try:
            budget = (0, float(budget_max)) 
        except ValueError:
            budget = default_budget 

    test_scenario = generate_test_scenario(budget_range=budget)
    furniture_data = test_scenario["furniture_data"]

    target_color = None
    target_color_info = None

    if color_category and chosen_color:
        category_index = int(color_category)
        if category_index in fallback_rgb_ranges:
            color_dict = fallback_rgb_ranges[category_index]["color_type"]
            if chosen_color in color_dict:
                chosen_color_hex = color_dict[chosen_color]
                try:
                    target_color_rgb = sRGBColor.new_from_rgb_hex(chosen_color_hex)
                    target_color = convert_color(target_color_rgb, LabColor)

                    target_color_info = {
                        "category": fallback_rgb_ranges[category_index]["color_category"],
                        "color_name": chosen_color,
                        "color_value": chosen_color_hex,
                        "lab_color": {
                            "lab_l": target_color.lab_l,
                            "lab_a": target_color.lab_a,
                            "lab_b": target_color.lab_b
                        }
                    }
                except Exception as e:
                    print(f"⚠️ Color conversion error: {e}")
                    target_color = None  

    if not isinstance(target_color, LabColor):
        target_color = None

    furniture_data = preprocess_furniture_data(furniture_data)

    print(f"🔹 Final Inputs Before Recommendation Call:")
    print(f"   Room Type: {room_type}")
    print(f"   Style: {style}")
    print(f"   Choice: {choice} ({MODE_NAMES.get(choice, 'Unknown Mode')})")
    print(f"   Budget: {budget}")
    print(f"   Target Color: {target_color_info}")

    recommendations = None
    try:
        recommendations = recommend_furniture(furniture_data, target_color, budget, method="genetic")
    except Exception as e:
        print(f"❌ Error in `recommend_furniture`: {e}")
        return templates.TemplateResponse("error.html", {"request": request, "detail": str(e)})

    if not recommendations:
        print("⚠️ No recommendations found, using fallback mechanism.")
        recommendations = fallback_mechanism(furniture_data, {"budget": budget, "target_color": target_color})

    formatted_recommendations = [format_recommendation_for_serialization(rec) for rec in recommendations]

    result_data = {
        "room_type": room_type,
        "style": style,
        "recommendation_mode": MODE_NAMES.get(choice, "Unknown Mode"), 
        "budget_range": budget,
        "total_price": sum(rec["item"]["price"] for rec in formatted_recommendations),
        "target_color": target_color_info if target_color_info else None,
        "recommendations": formatted_recommendations
    }

    return templates.TemplateResponse("result.html", {"request": request, "result": result_data})

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8000, reload=True)
