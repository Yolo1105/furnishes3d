"""
Command-line interface for conversational furniture layout generation.

This provides an interactive CLI where users can describe layouts in natural language.
"""

import sys
import os
sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from interfaces.conversational_generator import ConversationalGenerator
from visualization.layout_plot import plot_layout


def main():
    """Interactive CLI for natural language layout generation"""
    print("=" * 70)
    print("🏠 Conversational Furniture Layout Generator")
    print("=" * 70)
    print("\nDescribe your room layout in natural language!")
    print("Examples:")
    print("  - 'I need a bed near the window'")
    print("  - 'I work from home, so I need a desk and chair'")
    print("  - 'I want a cozy reading corner'")
    print("\nType 'help' for more examples, 'quit' to exit, 'show' to see current layout")
    print("-" * 70)
    
    generator = ConversationalGenerator()
    
    while True:
        try:
            user_input = input("\nYou: ").strip()
            
            if not user_input:
                continue
            
            if user_input.lower() in ['quit', 'exit', 'q']:
                print("Goodbye! 👋")
                break
            
            if user_input.lower() == 'help':
                print_help()
                continue
            
            if user_input.lower() == 'show':
                current_layout = generator.context.get_current_layout()
                if current_layout:
                    print("\n📐 Current Layout:")
                    for furniture in current_layout:
                        print(f"  - {furniture.type} at ({furniture.x:.1f}, {furniture.y:.1f})")
                    
                    # Save visualization
                    plot_layout(
                        current_layout,
                        generator.room_config["room_width"],
                        generator.room_config["room_height"],
                        save_path="output/current_layout.png",
                        title="Current Layout"
                    )
                    print("\n💾 Layout saved to output/current_layout.png")
                else:
                    print("No layout generated yet. Describe what you need!")
                continue
            
            if user_input.lower() == 'summary':
                summary = generator.get_conversation_summary()
                print(f"\n📊 Conversation Summary:")
                print(f"  Total turns: {summary['total_turns']}")
                print(f"  Layout versions: {summary['layout_versions']}")
                print(f"  Has current layout: {summary['has_current_layout']}")
                if summary['has_current_layout']:
                    print(f"  Furniture count: {summary['furniture_count']}")
                if summary['preferences']:
                    print(f"  Preferences: {summary['preferences']}")
                if summary['recent_actions']:
                    print(f"  Recent actions: {', '.join(summary['recent_actions'])}")
                continue
            
            if user_input.lower().startswith('go back'):
                # Parse "go back" or "go back 2"
                steps = 1
                parts = user_input.lower().split()
                if len(parts) >= 3 and parts[2].isdigit():
                    steps = int(parts[2])
                
                result = generator.go_back(steps)
                if result['status'] == 'restored':
                    print(f"\n✅ {result['message']}")
                    print(f"   Restored layout with {len(result['layout'])} furniture items")
                else:
                    print(f"\n❌ {result['message']}")
                continue
            
            # Process input
            print("\n🤔 Processing...")
            result = generator.process_input(user_input, visualize=True)
            
            if result['status'] == 'refined':
                print(f"\n✅ Layout refined!")
                print(f"   Action: {result['action']}")
                print(f"   {result.get('message', 'Layout updated')}")
                if result.get('moved_furniture'):
                    print(f"   Moved: {result['moved_furniture']}")
                    if result.get('new_position'):
                        print(f"   New position: {result['new_position']}")
                continue
            
            if result['status'] == 'needs_clarification':
                print(f"\n❓ I need to clarify:")
                questions = result.get('clarification_questions', [])
                question_details = result.get('question_details', [])
                
                for i, question in enumerate(questions, 1):
                    print(f"\n   {i}. {question}")
                    # Show additional context if available
                    if question_details and i <= len(question_details):
                        detail = question_details[i-1]
                        if detail.get('context'):
                            print(f"      ({detail['context']})")
                        if detail.get('affects'):
                            print(f"      This affects: {detail['affects']}")
                continue
            
            if result['status'] == 'success':
                print(f"\n✅ Layout generated successfully!")
                print(f"   Placed {len(result['layout'])} furniture items")
                
                # Phase 7: Enhanced explanations
                if result.get('explanation'):
                    print(f"\n💡 Why I placed things this way:")
                    explanations = result['explanation']
                    for furniture in result['layout']:
                        f_type = furniture.type
                        explanation = explanations.get(f_type, "placed according to your preferences")
                        print(f"   • {f_type}: {explanation}")
                
                # Show layout
                print(f"\n📐 Layout:")
                for furniture in result['layout']:
                    print(f"   • {furniture.type} at ({furniture.x:.1f}, {furniture.y:.1f}), rotation: {furniture.rotation}°")
                
                print(f"\n💾 Visualization saved to output/conversational/")
                
            elif result['status'] == 'partial':
                print(f"\n⚠️  Layout generated but some items couldn't be placed")
                print(f"   Successfully placed {len(result['layout'])} items")
                if hasattr(generator.generator, 'hybrid_failed_items'):
                    print(f"   Failed items: {', '.join(generator.generator.hybrid_failed_items)}")
                
                # Phase 7: Explain why items couldn't be placed
                if result.get('explanation'):
                    print(f"\n💡 Explanations for placed items:")
                    for f_type, explanation in result['explanation'].items():
                        print(f"   • {f_type}: {explanation}")
            
            elif result['status'] == 'error':
                # Phase 8: Handle errors gracefully
                print(f"\n❌ {result.get('message', 'An error occurred')}")
                if result.get('partial_layout'):
                    print(f"   Partial layout with {len(result['partial_layout'])} items saved")
            
            if result.get('feasibility_issues'):
                print(f"\n⚠️  Feasibility Issues:")
                for issue in result['feasibility_issues']:
                    print(f"   • {issue}")
            
        except KeyboardInterrupt:
            print("\n\nGoodbye! 👋")
            break
        except Exception as e:
            print(f"\n❌ Error: {e}")
            import traceback
            traceback.print_exc()


def print_help():
    """Print help information"""
    print("\n" + "=" * 70)
    print("📖 Help - How to describe your layout")
    print("=" * 70)
    print("\nYou can describe furniture and constraints in natural language:")
    print("\n🏠 Furniture Types:")
    print("  - bed, desk, sofa, chair, table, wardrobe, bookshelf, etc.")
    print("  - 'I need a place to work' → desk")
    print("  - 'I want seating for guests' → sofa")
    print("\n📍 Spatial Constraints:")
    print("  - 'near the window', 'in the corner', 'against the wall'")
    print("  - 'not too close to the door', 'facing the window'")
    print("\n💼 Lifestyle Descriptions:")
    print("  - 'I work from home' → desk + good lighting")
    print("  - 'I practice yoga' → floor space")
    print("  - 'I host dinner parties' → dining area")
    print("\n🔄 Refinement:")
    print("  - 'Move the desk to the other wall'")
    print("  - 'I don't like that, try something else'")
    print("\nCommands:")
    print("  - 'show' - Display current layout")
    print("  - 'summary' - Show conversation summary")
    print("  - 'go back' or 'go back 2' - Restore previous layout version")
    print("  - 'help' - Show this help")
    print("  - 'quit' - Exit")
    print("\nPhase 3 Refinement Examples:")
    print("  - 'Move the desk a bit to the left'")
    print("  - 'Remove the bed'")
    print("  - 'Keep the desk but change everything else'")
    print("  - 'Try again' or 'I don't like that'")
    print("=" * 70)


if __name__ == "__main__":
    main()

