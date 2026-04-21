import csv

def read_product_info_from_csv(filename):
    furniture_options = {
        "living room": {},
        "bedroom": {},
        "dining room": {},
        "home office": {}
    }
    
    design_styles = {
        "Chinese Style": {},
        "Japanese Style": {},
        "Modern Style": {},
        "Industrial Style": {},
        "Scandinavian Style": {},
        "Mediterranean Style": {}
    }

    with open(filename, 'r', newline='') as csvfile:
        reader = csv.DictReader(csvfile)
        for row in reader:
            product_name = row.get('Product Name')
            product_category = row.get('Product Categories')
            variant_price = float(row.get('Variant Price').replace('$', '').replace(',', '').strip())
            style = row.get('Style')

            if product_category in furniture_options:
                furniture_options[product_category][product_name] = variant_price

            if style in design_styles:
                design_styles[style][product_name] = variant_price

    return furniture_options, design_styles

