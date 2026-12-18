// A curated format library. Each format is a distinct writing brief, not a separate model.
export const SCRIPT_FORMATS = [
  { category: 'Social video', items: ['Instagram Reel','TikTok video','YouTube Short','LinkedIn video','Facebook Reel','Pinterest video pin','Snapchat Spotlight','YouTube intro','YouTube outro','Community update'] },
  { category: 'Storytelling', items: ['Personal story','First-person anecdote','Origin story','Before-and-after story','Turning point story','A day in my life','Unexpected lesson','Behind-the-scenes story','Customer story','Folklore retelling'] },
  { category: 'Education', items: ['Explainer','Step-by-step tutorial','Beginner guide','Myth versus fact','Common mistakes','Quick tips','Do and dont','Mini lesson','Concept breakdown','FAQ answer'] },
  { category: 'Business and marketing', items: ['Product launch','Product demo','Feature spotlight','Brand story','Founder story','Customer testimonial','Problem-solution ad','Comparison ad','Offer announcement','App walkthrough'] },
  { category: 'Entertainment', items: ['Comedy sketch','Observational humour','Satire','Fun facts','Trivia challenge','Would you rather','Top five list','Guess the answer','Plot twist','POV scenario'] },
  { category: 'Motivation and personal growth', items: ['Motivational speech','Daily affirmation','Life lesson','Habit challenge','Mindset shift','Confidence boost','Discipline reminder','Overcoming setbacks','Reflective monologue','Journal prompt'] },
  { category: 'Documentary and history', items: ['Mini documentary','Historical snapshot','Biography','Person profile','Timeline story','Forgotten history','Invention story','Place documentary','Event explainer','Then and now'] },
  { category: 'Food and cooking', items: ['Recipe tutorial','Ingredient spotlight','Kitchen hack','Food origin story','Taste test','Street food feature','Meal prep guide','Cooking mistake','Plating walkthrough','Food review'] },
  { category: 'Art and culture', items: ['Artist profile','Artwork breakdown','Art history explainer','Creative process','Exhibition preview','Design critique','Cultural tradition','Craft tutorial','Visual storytelling','Museum-style narration'] },
  { category: 'Science and ideas', items: ['Science explainer','Psychology insight','Philosophy reflection','Thought experiment','Space fact','Nature documentary','Technology explainer','Future scenario','Ethical dilemma','Big question'] },
  { category: 'News and communication', items: ['News brief','Weekly roundup','Event announcement','Public service message','Awareness campaign','Community invitation','Press statement','Opinion commentary','Research summary','Campaign appeal'] }
];
export const ALL_SCRIPT_FORMATS = SCRIPT_FORMATS.flatMap(group => group.items.map(name => ({ name, category: group.category })));
export const DEFAULT_FORMAT = 'Instagram Reel';
