/** Map of raw item prefixes to human-friendly display names.
 *  Falls back to auto-generated label if no mapping exists. */
const DISPLAY_NAMES: Record<string, string> = {
  "4_Bathroom_Flush": "Toilet",
  "4_Bathroom_Faucet": "Sink Faucet",
  "4_Bathroom_Box": "Bathroom Cabinet",
  "4_Bathroom_Trash Can": "Trash Can",
  "4_Bathroom_Shower": "Shower",
  "4_Bathroom_Mirror": "Bathroom Mirror",
  "4_Bedroom_Abajour": "Bedside Lamp",
  "4_Kitchen_Freezer": "Refrigerator",
  "4_Kitchen_Microwave": "Microwave",
  "4_Kitchen_WashMachine": "Washing Machine",
  "4_Kitchen_Handle": "Cabinet Handle",
  "4_Kitchen_Sink": "Kitchen Sink",
  "4_Kitchen_Oven": "Oven",
  "4_Kitchen_Cook": "Cooktop",
  "4_Lamp_Pedestal": "Floor Lamp",
  "4_Living Room": "Living Room Accent",
  "4_Coffee_Machine": "Coffee Machine",
  "4_Closet_Mirror": "Closet Mirror",
  "4_Dinner_Chair": "Dining Chair",
  "4_Dinner_Table": "Dining Table",
  "5_Vegetation_Palm": "Indoor Plant",
  "6_Picture": "Wall Picture",
  "7_Books": "Books",
  "7_Magazines": "Magazines",
};

/** Get the display name for an item prefix. Falls back to the auto-generated label. */
export function getDisplayName(prefix: string, autoLabel: string): string {
  return DISPLAY_NAMES[prefix] ?? autoLabel;
}
