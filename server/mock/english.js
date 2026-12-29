// Original microfiction. Each response earns one mark for textual evidence and one for interpretation.
// The samples illustrate a reading. Other readings supported by the passage are equally valid.
const items = [];
module.exports = items;
function passage(group, text, questions) {
  questions.forEach(([topic, task, evidence, reading, skill], index) => {
    if (!text.includes(evidence)) throw new Error('Missing textual evidence in ' + group);
    items.push({
      key: group + '-' + index, group, topic,
      stem: text + '\n\n' + task + ' Support your reading with a detail from the passage.',
      answer: '“' + evidence + '” — ' + reading,
      type: 'long', marks: 2, options: [],
      criteria: ['Identify relevant evidence such as “' + evidence + '” by quotation or accurate reference.', skill]
    });
  });
}

passage('crossing', 'The little ferry went for scrap on Friday. On Monday we took the bridge. Gran paid me twenty cents at the front door and took a seat behind me on the bus. At the river she raised two fingers to her cap. Down there, a pelican bobbed in the empty berth.', [
  ['Structure', 'How does the opening establish the speed of change?', 'On Monday', 'A whole way of crossing the river disappears over a single weekend.', 'Connect the compressed chronology to the abrupt transition.'],
  ['Characterisation', 'What might the payment tell us about Gran?', 'paid me twenty cents', 'She pays the narrator a fare at home, keeping the old ferry ritual alive in play.', 'Infer what the private exchange preserves.'],
  ['Gesture', 'What does Gran communicate without speaking?', 'raised two fingers to her cap', 'Her small salute honours the absent boat and its crew.', 'Explain a plausible emotional meaning of the salute.'],
  ['Imagery', 'How does the closing image convey absence?', 'a pelican bobbed in the empty berth', 'The bird moves as a vessel might, drawing attention to how little occupies the space now.', 'Relate the bird or its movement to the missing ferry.']
]);

passage('hem', 'Dad made the concert trousers on the kitchen table. The needle stuttered over the thick bits. Twice he unpicked the same leg. When I stepped onto the stage, the cuffs brushed my shoes exactly once per stride. I kept time with them all the way to the piano.', [
  ['Sound', 'How does the description of the needle make the work audible?', 'stuttered', 'The word suggests a broken series of taps as the machine struggles.', 'Explain the irregular sound evoked by the verb.'],
  ['Characterisation', 'What reveals the standard Dad sets himself?', 'Twice he unpicked the same leg', 'He is prepared to undo his own work repeatedly to get the fit right.', 'Infer a quality from the repeated work.'],
  ['Perspective', 'How does the narrator experience the stage entrance physically?', 'the cuffs brushed my shoes', 'The light contact grounds the performer in the sensation of each step.', 'Explain the effect of the tactile focus.'],
  ['Structure', 'How does the ending resolve the broken rhythm of the opening?', 'I kept time with them', 'The irregular start at the machine produces a steady beat that carries into the performance.', 'Trace the shift from interrupted to regular rhythm.']
]);

passage('tide', 'The estate agent called our street waterfront. Mum drew a pencil line across the pantry door at the height of my elbow. The next morning the sea had signed beneath it in brown. We ate breakfast on the stairs, bowls balanced on our knees.', [
  ['Irony', 'Why does the sales description become unsettling?', 'waterfront', 'A word that promises a desirable view comes to mean water entering the home.', 'Connect the favourable sales language to the flood.'],
  ['Scale', 'How does the narrator make the water level personal?', 'at the height of my elbow', 'A body supplies the measure, letting us imagine standing in water that deep.', 'Relate bodily measurement to the danger or intimacy of the scene.'],
  ['Personification', 'What role does the sea take in the pantry?', 'signed beneath it in brown', 'The sea acts like a second writer, leaving mud as its signature under the human mark.', 'Interpret the sea as an agent making a mark.'],
  ['Setting', 'What does the last location tell us about family life?', 'breakfast on the stairs', 'An ordinary meal moves uphill inside the house, showing how the family adapts to disruption.', 'Explain how the changed meal setting reveals adaptation.']
]);

passage('bench', 'At trials I ran the length of the pitch in eleven seconds. The coach wrote something small. I ran it in ten. He capped his pen. By winter I knew the names of every beetle that lived under the substitutes’ bench.', [
  ['Narrative voice', 'What matters to the speaker at the start?', 'eleven seconds', 'The speaker records exact times as though selection can be secured by measurable speed.', 'Infer a priority from the precision of the account.'],
  ['Ambiguity', 'How is the coach’s judgement kept from us?', 'something small', 'We see the act of writing through the runner’s eyes without learning what was recorded.', 'Explain the limits of the narrator’s knowledge.'],
  ['Pacing', 'How does the coach’s final action interrupt the momentum?', 'He capped his pen', 'The clipped sentence closes the assessment just as the runner improves.', 'Link the abrupt action or syntax to a sense of finality.'],
  ['Inference', 'How does the last sentence imply the outcome of the trials?', 'every beetle', 'The comic extent of this knowledge suggests a season spent sitting out matches.', 'Explain how detailed observation implies time on the bench.']
]);

passage('laundry', 'Every roof on our block flew white sheets for the wedding. On ours, my sister pegged up a single red sock. From the car below the bride leaned out, laughing, and showed us its twin on her foot.', [
  ['Setting', 'How does the opening establish a shared celebration?', 'Every roof', 'The whole block takes part, turning individual homes into a public display.', 'Relate the breadth of participation to community.'],
  ['Colour', 'How does the sister stand out visually?', 'a single red sock', 'One small point of red breaks the field of matching white fabric.', 'Explain the effect of the contrast in colour or quantity.'],
  ['Metaphor', 'How does the verb describing the sheets change their significance?', 'flew white sheets', 'The washing becomes flags raised for a ceremony.', 'Interpret the implied link between laundry and flags.'],
  ['Revelation', 'How does the bride change our reading of the sister’s action?', 'showed us its twin', 'The matching sock reveals a private joke shared across the public procession.', 'Explain how the match reveals complicity.']
]);

passage('weather', 'On air, my father had a voice like a warm coat. He said the storm would pass by noon. At home he stood in the hall, turning the little brass key of the barometer until my mother put her hand over his.', [
  ['Simile', 'How does the comparison introduce the broadcaster?', 'like a warm coat', 'Listeners can imagine his voice wrapping them in protection.', 'Connect a property of the coat to the effect of his voice.'],
  ['Tone', 'What creates an impression of confidence in the forecast?', 'would pass by noon', 'The firm prediction and precise deadline leave little room for doubt.', 'Link the phrasing or timing to apparent certainty.'],
  ['Contrast', 'What private feeling complicates the public performance?', 'turning the little brass key', 'His restless attention to the instrument suggests anxiety despite his calm forecast.', 'Relate a private action to the public impression.'],
  ['Gesture', 'How might the mother respond to a need that goes unspoken?', 'put her hand over his', 'The touch interrupts the checking and offers reassurance to the person who reassures others.', 'Interpret how the touch addresses his behaviour.']
]);

passage('dictionary', 'Our new neighbour asked for the word for the purple trees. Jacaranda, I told her, slow and loud. She wrote it down. Then she named six shades of purple in her language. I went inside for a bigger notebook.', [
  ['Voice', 'What assumption might shape the narrator’s first reply?', 'slow and loud', 'The speaker may mistake a gap in vocabulary for a general difficulty understanding.', 'Infer a defensible assumption from the manner of speech.'],
  ['Characterisation', 'How does the neighbour show curiosity?', 'She wrote it down', 'Recording the word suggests she wants to remember it beyond this encounter.', 'Explain what the note suggests about learning.'],
  ['Contrast', 'How do the quantities in the exchange alter the balance of knowledge?', 'six shades of purple', 'The visitor offers six distinctions in exchange for one name, becoming the teacher.', 'Relate the numerical contrast to a change in authority.'],
  ['Ending', 'What makes the last action gently comic?', 'a bigger notebook', 'The narrator now needs even more space than the supposed pupil.', 'Explain the humorous reversal implied by the object.']
]);

passage('lift', 'The lift stopped between eight and nine. A man in a silver tie pressed the alarm. A girl with a violin case sat down. After a minute she asked what key the alarm was in. After two we were all humming.', [
  ['Setting', 'How does the first sentence create uncertainty?', 'between eight and nine', 'The passengers are suspended somewhere with no ordinary exit.', 'Connect the in-between location to vulnerability.'],
  ['Characterisation', 'How do the first two responses to being stuck differ?', 'sat down', 'While the man immediately seeks help, the girl settles in for a wait.', 'Explain the contrast between the two responses.'],
  ['Perspective', 'How does the girl transform the meaning of a sound?', 'what key the alarm was in', 'She hears the warning as a musical note that can be explored.', 'Describe how musical attention recasts the alarm.'],
  ['Structure', 'How does the repeated time marker register a social change?', 'After two we were all humming', 'In a measured minute the girl’s individual question becomes a collective activity.', 'Connect the parallel time markers to growing participation.']
]);

passage('apricots', 'The council painted a blue cross on the apricot tree. By dusk, jars stood on every doorstep in our lane. Each lid bore the same instruction in Mrs Kaur’s hand. Return the stone. In spring, a dozen green hooks tugged at the soil along the fence.', [
  ['Symbolism', 'What might the mark on the tree signal?', 'a blue cross', 'The official mark suggests that the tree has been singled out, perhaps for removal.', 'Offer a plausible meaning for the official mark without assuming certainty.'],
  ['Characterisation', 'What reveals the scale of Mrs Kaur’s organising?', 'every doorstep', 'Her handwritten instructions reach the entire lane within the day.', 'Connect distribution or timing to her initiative.'],
  ['Syntax', 'Why give the instruction a sentence of its own?', 'Return the stone', 'The short imperative makes saving a seed the urgent centre of the story.', 'Link the isolated command to its emphasis.'],
  ['Metaphor', 'How does the final image suggest resistance?', 'green hooks tugged', 'The curved shoots appear to pull against the soil, giving new life a determined energy.', 'Explain how shape or movement suggests persistence.']
]);

passage('receipt', 'My first pay bought a loaf, a jar of olives and a bus ticket home. I tucked the receipt into my passport. Years later at the border, an officer unfolded it and asked if I had anything to declare. I nearly said the olives.', [
  ['Listing', 'What impression of the first wage does the shopping list create?', 'a loaf, a jar of olives and a bus ticket', 'Small everyday purchases give the early achievement a modest scale.', 'Infer the significance of the concrete purchases.'],
  ['Symbolism', 'What does the storage place suggest about the receipt?', 'into my passport', 'The speaker keeps the proof of earnings alongside proof of identity, giving it personal importance.', 'Interpret why a disposable record belongs among important papers.'],
  ['Time', 'How does the narrative make the keepsake’s survival striking?', 'Years later', 'A sudden leap shows that a fragile scrap has outlasted the food and the journey.', 'Relate the time jump to the endurance of the receipt.'],
  ['Humour', 'Why is the unspoken reply funny?', 'I nearly said the olives', 'The routine border question briefly summons the memory of groceries bought years ago as if they were still present.', 'Explain the mismatch between the question and the remembered purchase.']
]);

passage('chalk', 'For weeks the chalk goalposts stood on the factory wall. Then the rain took the left one. We played on until dark, arguing about the width of a memory.', [
  ['Setting', 'How do the players repurpose their surroundings?', 'on the factory wall', 'Drawing on industrial space turns it into a shared playing field.', 'Explain the imaginative use of the wall.'],
  ['Personification', 'What part does rain play in the game?', 'the rain took', 'Like a thief the rain removes something the players depend on.', 'Interpret the agency given to rain.'],
  ['Characterisation', 'What shows the players’ commitment?', 'played on until dark', 'They keep the match going despite the missing boundary.', 'Infer determination from continuing play.'],
  ['Metaphor', 'Why is the final dispute difficult to settle?', 'the width of a memory', 'An exact distance now depends on competing recollections.', 'Contrast measurable space with subjective recall.']
]);

passage('understudy', 'I knew the queen’s speeches, her cough, even the three steps she took before dying. On opening night she arrived pink with health. I held the moon above her on a pole and tried to keep it steady.', [
  ['Listing', 'What does the opening list reveal about preparation?', 'her cough', 'The speaker has studied tiny mannerisms alongside the lines.', 'Infer the depth of preparation.'],
  ['Irony', 'Why might good health be disappointing here?', 'pink with health', 'A healthy lead leaves the prepared understudy waiting in the wings.', 'Relate the lead’s fitness to the narrator’s prospects.'],
  ['Contrast', 'How does the narrator’s actual job compare with the imagined role?', 'held the moon above her', 'The potential queen becomes an unseen supporter of someone else’s performance.', 'Explain the change in visibility or status.'],
  ['Ambiguity', 'What feeling might the final effort conceal?', 'tried to keep it steady', 'The effort could suggest trembling from disappointment as the show continues.', 'Offer a plausible emotional reading of physical effort.']
]);

passage('quiet', 'At the library a sign requested silence in four languages. Underneath, two boys were having a furious argument in sign. Their hands flashed like fish. The librarian watched until one of them won, then raised both thumbs.', [
  ['Irony', 'How do the boys test the meaning of the rule?', 'a furious argument in sign', 'They can argue intensely while obeying the request for silence.', 'Identify the tension between quiet and conflict.'],
  ['Setting', 'What does the notice suggest about the library’s users?', 'four languages', 'The institution expects readers from several language communities.', 'Infer diversity from the notice.'],
  ['Simile', 'What does the comparison convey about signing?', 'like fish', 'Rapid flickers of movement make the conversation look lively and fluid.', 'Connect a quality of fish to the movement.'],
  ['Gesture', 'How does the librarian join the exchange?', 'raised both thumbs', 'The librarian responds with a silent sign of approval, adopting the boys’ mode of communication.', 'Relate the gesture to participation or approval.']
]);

passage('map', 'My uncle maps the town by smell. Turn left at the bread, right at the diesel. Since the bakery shut he takes the long way round, past the school where they still sharpen pencils by hand.', [
  ['Perspective', 'What makes this way of mapping unusual?', 'by smell', 'Scents serve as coordinates usually supplied by visible landmarks.', 'Explain how scent organises space.'],
  ['Voice', 'How is the reader drawn into the route?', 'Turn left', 'A direct command puts us in the position of a traveller following instructions.', 'Explain the effect of imperative address.'],
  ['Structure', 'How does the closure alter the uncle’s routine?', 'the long way round', 'Losing one scent disrupts a whole sequence of directions.', 'Link the detour to the missing landmark.'],
  ['Imagery', 'What sensory detail might replace the bakery?', 'sharpen pencils by hand', 'The smell of fresh wood shavings could guide him past the school.', 'Infer an implied scent from the school activity.']
]);

passage('lantern', 'At six we lit paper lanterns for the boats coming home. At seven the harbour filled with small suns. At eight there was one lantern left in my hand. Its wire handle had bitten a red smile into my palm.', [
  ['Structure', 'How does the clock shape tension?', 'At eight', 'Regular hourly updates draw attention to how long one person has waited.', 'Link repeated time signals to mounting suspense.'],
  ['Metaphor', 'How is the harbour made festive?', 'small suns', 'Many points of warm light turn the evening into a miniature daylight spectacle.', 'Interpret the brightness or warmth of the metaphor.'],
  ['Perspective', 'Where does the story narrow from collective to personal?', 'my hand', 'The communal lighting gives way to one person alone holding a lantern.', 'Explain the shift from shared to individual experience.'],
  ['Irony', 'Why is the final description of a smile uncomfortable?', 'bitten a red smile', 'A shape associated with joy is a painful mark of prolonged waiting.', 'Contrast the cheerful shape with physical distress.']
]);

passage('museum', 'In the museum our old stove wore a little velvet rope. The label said the maker was unknown. My brother knelt and pointed through the glass at three crooked letters scratched into the foot. He still writes his E backwards.', [
  ['Personification', 'How has the stove gained status?', 'wore a little velvet rope', 'The barrier becomes an elegant accessory for a familiar appliance.', 'Explain how presentation elevates the stove.'],
  ['Voice', 'How does the label differ from the family’s account?', 'the maker was unknown', 'The label records an impersonal gap while the family recognises intimate traces of use.', 'Distinguish official knowledge from personal memory.'],
  ['Setting', 'What keeps the family physically apart from their old possession?', 'through the glass', 'The case allows recognition while preventing the casual touch once possible at home.', 'Interpret the effect of the display barrier.'],
  ['Inference', 'What can the final clue establish about the letters?', 'writes his E backwards', 'The habit suggests the brother scratched the letters, leaving the actual stove maker unidentified.', 'Distinguish identifying the writer from identifying the manufacturer.']
]);

passage('sprint', 'We were neck and neck until the last corner. Then Ada glanced at the grandstand. I saw her father there, still in his floury apron, clapping a white cloud into the air. She won by a street.', [
  ['Pacing', 'How does the opening establish competitive tension?', 'neck and neck', 'The runners are so close that either could take the race.', 'Explain how the idiom creates uncertainty.'],
  ['Structure', 'Which moment marks the turning point?', 'Ada glanced at the grandstand', 'The glance breaks the account of running and introduces a possible source of renewed energy.', 'Connect the interruption to the changed race.'],
  ['Imagery', 'What does the cloud reveal about the father’s arrival?', 'clapping a white cloud', 'Loose flour suggests he has come straight from work to cheer.', 'Infer recent activity from the visual detail.'],
  ['Hyperbole', 'What does the winning margin convey about the narrator’s experience?', 'by a street', 'The exaggerated distance makes the sudden defeat feel enormous.', 'Relate exaggeration to the scale of the reversal.']
]);

passage('wintercoat', 'My mother posted winter to me in a cardboard box. A wool coat. Two gloves. A jar of plum jam wrapped in yesterday’s local paper. I read the football results first, standing in the heat of my new kitchen.', [
  ['Metaphor', 'How can a season travel by post?', 'posted winter', 'Objects associated with winter carry the feeling of a season from home.', 'Explain the substitution of seasonal objects for winter.'],
  ['Syntax', 'What do the short fragments suggest about opening the parcel?', 'A wool coat. Two gloves.', 'Each pause mimics lifting out and noticing an item separately.', 'Connect sentence fragments to the pace of unpacking.'],
  ['Characterisation', 'What seems most urgent to the recipient?', 'football results first', 'Local news takes priority over the gifts, suggesting a hunger for connection.', 'Infer a priority from the order of attention.'],
  ['Contrast', 'How does the kitchen sharpen the sense of distance?', 'the heat of my new kitchen', 'The warmth makes the winter clothing feel transported from a different climate and life.', 'Connect temperature contrast to separation.']
]);

passage('watch', 'The watchmaker accepted payment in stories. For a cracked face he wanted a wedding. For a broken spring, a narrow escape. When I brought him my grandfather’s watch he slid the bolt across the door and put the kettle on.', [
  ['World building', 'What unusual economy governs the shop?', 'payment in stories', 'Personal experiences have exchange value and can purchase repairs.', 'Explain how narrative functions as currency.'],
  ['Structure', 'How does the repeated construction organise the prices?', 'For a broken spring', 'Parallel phrases pair each fault with a particular kind of tale like entries in a price list.', 'Relate parallel syntax to the pricing system.'],
  ['Gesture', 'What does closing the shop suggest about this customer?', 'slid the bolt', 'The watchmaker expects a conversation that deserves privacy or uninterrupted time.', 'Infer a reason for excluding interruptions.'],
  ['Ending', 'How does the final domestic action change the mood?', 'put the kettle on', 'Making tea turns a transaction into a welcome for a lengthy personal story.', 'Explain how hospitality changes the interaction.']
]);

passage('paint', 'We voted to paint the hall blue. The minutes recorded a unanimous decision. On Saturday everyone brought a tin. By lunchtime the hall was the sea in all its weathers.', [
  ['Voice', 'What effect does the formal record create?', 'a unanimous decision', 'Official language gives the impression that agreement is complete.', 'Interpret the apparent certainty of the formal register.'],
  ['Inference', 'What missing detail in the vote matters later?', 'paint the hall blue', 'The vote names a colour but leaves the shade open to each painter.', 'Identify the ambiguity in the original choice.'],
  ['Characterisation', 'What shows the group’s willingness to participate?', 'everyone brought a tin', 'Each voter contributes materials and follows through on the decision.', 'Infer commitment from the collective action.'],
  ['Metaphor', 'How does the sea image help us imagine the result?', 'the sea in all its weathers', 'Changes from calm to storm suggest patches of pale, dark and greyish blue.', 'Connect changing sea conditions to visual variation.']
]);

passage('ice', 'At the first crack of thunder the power went out. Mr Ho unlocked the freezer and rang his bicycle bell. Within minutes the street was eating ice cream by torchlight. Nobody took a second scoop until the upstairs windows opened.', [
  ['Sound', 'How do the two early sounds serve different purposes?', 'rang his bicycle bell', 'Thunder announces trouble while the bell deliberately calls people together.', 'Distinguish the functions of thunder and bell.'],
  ['Inference', 'Why might Mr Ho act so quickly?', 'unlocked the freezer', 'Without power the ice cream will melt, giving him a reason to share it promptly.', 'Link the outage to the urgency of distribution.'],
  ['Figurative language', 'Who is represented by the street?', 'the street was eating', 'The place stands for its residents, showing them acting as a community.', 'Explain the collective effect of naming the place for its people.'],
  ['Values', 'What principle seems to guide the second serving?', 'until the upstairs windows opened', 'People wait so neighbours still indoors can have a first helping.', 'Infer an expectation of fairness or inclusion.']
]);

passage('tutor', 'On Tuesday I taught Gran to send a message. On Wednesday she sent me a full stop. On Thursday another. By Sunday I had a little dotted road across my screen. On Monday my phone stayed dark and I walked the real one.', [
  ['Structure', 'How does the succession of days establish a routine?', 'On Thursday another', 'The repeated weekday openings make a daily message feel predictable.', 'Connect repeated day markers to expectation.'],
  ['Symbolism', 'How does a punctuation mark acquire personal meaning?', 'a full stop', 'Even an almost empty message becomes a sign that Gran is there.', 'Interpret the dot as a form of contact.'],
  ['Metaphor', 'What does the screen image link together?', 'a little dotted road', 'Successive dots resemble a route between the two homes.', 'Relate the digital pattern to a physical path.'],
  ['Motivation', 'Why might the narrator set out on Monday?', 'my phone stayed dark', 'The break in routine prompts concern and a visit to check on Gran.', 'Explain how silence motivates the walk without assuming an outcome.']
]);

passage('orchard', 'The first peach of summer was mine by ancient law. I was seven and had made the law last year. This morning a possum sat on the branch with juice on its chin. I convened an emergency meeting of the dog.', [
  ['Voice', 'How does the speaker claim authority over the fruit?', 'mine by ancient law', 'Grand legal language presents a personal wish as a binding tradition.', 'Relate the register to the claim of authority.'],
  ['Irony', 'What undermines the supposed age of the rule?', 'made the law last year', 'The law is only a year old, making the grand claim comically inflated.', 'Explain the contradiction in the timeline.'],
  ['Imagery', 'What makes the possum look guilty?', 'juice on its chin', 'A sticky trace of the missing fruit acts like evidence at a trial.', 'Link the visible trace to suspected theft.'],
  ['Humour', 'How does the final choice of audience sustain the joke?', 'meeting of the dog', 'A single pet forms the entire council for the child’s solemn emergency.', 'Explain the mismatch between formal procedure and the audience.']
]);

passage('radio', 'The radio at the barber’s had lost its dial. Every afternoon we heard the same station from across the strait. I learnt the names of their bus stops and the prices of their pears. The day the dial was fixed I asked him to leave it there.', [
  ['Setting', 'What limits the listeners’ choice?', 'lost its dial', 'A broken control ties the shop to one station.', 'Explain how a physical defect shapes listening.'],
  ['Perspective', 'How does the language preserve a sense of distance?', 'their bus stops', 'Repeated ownership words keep the other community distinct despite growing familiarity.', 'Explain the distancing effect of the pronoun.'],
  ['Detail', 'Why might the price of fruit matter here?', 'prices of their pears', 'Knowledge of ordinary purchases makes life across the water feel familiar.', 'Connect mundane information to everyday intimacy.'],
  ['Structure', 'How does the repair reveal an unexpected preference?', 'leave it there', 'Once free to change stations the narrator chooses the old restriction willingly.', 'Explain the change from necessity to choice.']
]);

passage('stairs', 'Someone had written COURAGE in wet cement at the foot of the diving tower. I read it going up. I read it coming down. The next time I saw it, the letters were shaking under a skin of water on my goggles.', [
  ['Typography', 'How does the appearance of the word affect its force?', 'COURAGE', 'The capitals make the inscription seem to shout encouragement or a challenge.', 'Explain a visual effect of capital letters.'],
  ['Repetition', 'How does the repeated sentence opening show hesitation?', 'I read it coming down', 'The mirrored lines imply a climb followed by a retreat past the same spot.', 'Link verbal symmetry to reversed movement.'],
  ['Inference', 'What likely happened in the omitted interval?', 'water on my goggles', 'The wet lenses suggest the diver finally entered the pool.', 'Use the changed physical evidence to infer an event.'],
  ['Imagery', 'How might the last description echo the diver’s feelings?', 'letters were shaking', 'The wavering view recalls trembling nerves even after the attempt.', 'Relate apparent movement to an emotional state.']
]);

passage('violas', 'The orchestra tuned around an empty chair. A spare bow lay across the seat. Halfway through the slow movement I heard the missing viola quite distinctly. Across the aisle my brother was fingering the notes on his sleeve.', [
  ['Setting', 'How is attention directed to an absence?', 'around an empty chair', 'The players form a frame around the gap where a musician should be.', 'Explain how arrangement highlights absence.'],
  ['Symbolism', 'What makes the object on the chair poignant?', 'A spare bow', 'An instrument part ready for use emphasises the lack of a hand to play it.', 'Relate the unused object to the absent player.'],
  ['Perception', 'How could the narrator hear the absent part?', 'quite distinctly', 'The certainty suggests vivid musical memory filling a gap in the performance.', 'Offer a plausible account of the paradoxical hearing.'],
  ['Gesture', 'What connection emerges between the siblings?', 'fingering the notes on his sleeve', 'The brother silently performs what the narrator hears inwardly, suggesting shared knowledge of the music.', 'Connect the silent gesture to the narrator’s experience.']
]);

passage('shadow', 'At noon the new tower laid a ruler across our garden. On one side the bees worked the lavender. On the other Dad sat in a jumper, moving his chair an inch at a time to keep his knees in the sun.', [
  ['Metaphor', 'What does the ruler suggest about the shadow’s shape?', 'laid a ruler', 'The shadow divides the garden along a sharp straight edge.', 'Link the shape of a ruler to the implied boundary.'],
  ['Structure', 'How does the description organise the garden spatially?', 'On the other', 'Paired openings lead the eye across two contrasting halves.', 'Explain the effect of parallel spatial phrases.'],
  ['Contrast', 'What makes Dad’s clothing striking at this hour?', 'in a jumper', 'His need for warmth at midday suggests how effectively the tower blocks sunlight.', 'Connect clothing and time to local conditions.'],
  ['Scale', 'How does the story show a large development affecting a small routine?', 'an inch at a time', 'The enormous tower makes Dad adjust his chair in tiny increments to stay warm.', 'Connect the building to the scale of the human adjustment.']
]);

passage('tickets', 'The last cinema in town sold its seats on Sunday. We bought numbers twelve and thirteen. Mum put them facing the blank garage wall. That evening she handed me a bucket of popcorn and began, “The year was 1963.”', [
  ['Setting', 'How does the opening suggest the end of an era?', 'last cinema in town', 'Selling the seats removes the town’s remaining place for public film screenings.', 'Interpret the significance of the venue being the last.'],
  ['Detail', 'What might the consecutive numbers suggest about the purchase?', 'twelve and thirteen', 'The family has preserved a pair of neighbouring places to sit together.', 'Infer a reason for choosing adjacent seats.'],
  ['Expectation', 'How does the garage initially resemble a cinema?', 'facing the blank garage wall', 'The chairs face an empty space that could serve as a screen.', 'Connect the arrangement to audience expectations.'],
  ['Revelation', 'What takes the place of a projected film?', 'The year was 1963', 'Mum begins an oral story with a date, inviting the listener to imagine the pictures.', 'Explain the shift from watching to listening.']
]);

passage('kite', 'The kite climbed until the town below it fitted inside my thumbnail. At least that was how I drew it for Dad. In the photograph he sent back, my drawing covered the grey wall of his cabin from bunk to porthole.', [
  ['Scale', 'How does the first sentence create a sense of altitude?', 'inside my thumbnail', 'The apparent shrinking of a town to fingertip size implies a tremendous height.', 'Relate apparent size to imagined distance.'],
  ['Perspective', 'How does the second sentence revise the first?', 'how I drew it', 'The account becomes an artist’s imagined view from above.', 'Explain how the drawing reframes the initial viewpoint.'],
  ['Setting', 'What clues suggest where Dad is living?', 'from bunk to porthole', 'A compact sleeping space with a round window suggests a cabin aboard a vessel.', 'Infer a plausible location from the furnishings.'],
  ['Characterisation', 'How does Dad reply without words?', 'my drawing covered the grey wall', 'He displays the picture prominently and sends proof, communicating how much he values it.', 'Interpret the photograph as an emotional response.']
]);

passage('seed', 'The envelope said to allow ten days. For nine mornings we carried the pot to the window and back. On the tenth my daughter left for camp. On the eleventh I gave the first green leaf a full report of her whereabouts.', [
  ['Voice', 'What gives the opening a practical tone?', 'allow ten days', 'The precise instruction sounds like guidance printed on a seed packet.', 'Link the instruction or number to a practical register.'],
  ['Characterisation', 'How is shared anticipation made visible?', 'we carried the pot', 'The daily joint trip to the window turns waiting into a family ritual.', 'Connect repeated joint action to anticipation.'],
  ['Structure', 'How does the timing create a small disappointment?', 'On the tenth my daughter left', 'She leaves at the expected moment of growth and misses the leaf by one day.', 'Explain the near miss using the sequence of events.'],
  ['Personification', 'Why might the speaker brief a newly opened leaf?', 'a full report of her whereabouts', 'Treating the leaf as a fellow companion lets the parent share the experience of missing the child.', 'Explain the emotional function of addressing the plant.']
]);

// Independent passages give each of these topics a second setting for practice.
passage('band', 'The hall seated nine hundred. I counted six faces looking at me, then seven. Somewhere behind me our band finished its first song.', [
  ['Narrative voice', 'What seems to matter most to the narrator during the performance?', 'I counted six faces looking at me, then seven', 'Counting individual looks suggests a wish to be noticed, or anxiety about being watched. The music receives little attention.', 'Explain how the narrator’s choice of what to notice suggests a priority or feeling.']
]);

passage('umbrellas', 'They lowered the lamps. Rows of black umbrellas tilted towards the stage. Near the back, a yellow one bobbed twice. I knew where Dad was.', [
  ['Colour', 'How does the contrast in colour guide the reader’s eye to the father?', 'a yellow one bobbed twice', 'The difference in hue and number isolates a small movement in the crowd and makes the father easy to locate.', 'Explain how the yellow umbrella stands out against the black ones and draws attention to Dad.']
]);

passage('timetable', 'The bridge was still a pencil line on an envelope. Mara unfolded the bus timetable. ‘We cross at eight on Monday. Keep your ticket.’', [
  ['Tone', 'How does the wording of Mara’s speech make her sound sure of the journey?', 'We cross at eight on Monday', 'A fixed departure time or a practical command treats the proposed crossing as settled even though the bridge is only a plan.', 'Explain how a feature of Mara’s speech makes a planned journey sound certain.']
]);

passage('misprint', 'On her first day the librarian pencilled a tiny star beside a misprint. At her retirement party a child held out the book. ‘Did you draw this?’', [
  ['Time', 'How does the way the writer moves through time make the discovery of the star surprising?', 'At her retirement party', 'An entire career passes in a sentence while a faint pencil mark survives generations of readers.', 'Connect the jump across a working life to the survival of a small pencil mark.']
]);

passage('microphone', 'I announced the winner. The microphone gave a cough. In the thousand years before the sound came back, I learned the pattern of every tile on the floor.', [
  ['Hyperbole', 'What does the description of the pause suggest about the announcer’s feelings?', 'the thousand years before the sound came back', 'The impossible duration stretches a public silence into an ordeal and suggests embarrassment or discomfort.', 'Link the exaggerated duration or intense attention to detail to a plausible feeling during the silence.']
]);

passage('citygate', 'At the city gate a guard measured my shadow. ‘Two hours inside,’ she said, cutting it neatly in half. Outside, a shadowless crowd waited for sunrise.', [
  ['World building', 'What appears to determine access to this city? Limit your inference to what the passage suggests.', '‘Two hours inside,’ she said, cutting it neatly in half', 'A portion of shadow appears to buy time inside, which could explain why people with no shadow must wait.', 'Explain a plausible link between a person’s shadow and access to the city without assuming a universal price.']
]);

passage('equaliser', 'The bakery put a little radio beside the till. When the equaliser came, the bakery leapt to its feet. Even the man waiting for his change hugged a stranger.', [
  ['Figurative language', 'Who celebrates the goal, and what is the effect of describing them this way?', 'the bakery leapt to its feet', 'Using the name of the shop for everyone inside makes separate people seem briefly united in celebration.', 'Explain how describing the people through the bakery shapes the impression of their celebration.']
]);

passage('ladder', 'The judge found a spare chair and set it beside the winner. ‘The certificate has room for two names. Who held the ladder while you painted?’', [
  ['Values', 'What does the judge seem to believe about achievement?', 'Who held the ladder while you painted?', 'The question treats practical support as part of the achievement and suggests credit should be shared.', 'Connect the judge’s actions or words to an idea about teamwork, fairness or shared credit.']
]);

passage('breadvan', 'At six each morning a blue van collected the bread. At seven the loaves were still warm on the step. I wiped flour from my hands and looked up the driver\'s number.', [
  ['Motivation', 'Why might the narrator look for the driver’s number? Consider what changes in the scene.', 'At seven the loaves were still warm on the step', 'A broken routine gives a reason to check on the driver or the delivery. The passage leaves the cause open.', 'Link the missed collection to a plausible practical or personal reason for contacting the driver.']
]);

passage('landing', 'The note under my door read ‘please keep the landing clear’. On the second copy, slipped under at midnight, one word had changed its shape. ‘please keep the landing CLEAR’.', [
  ['Typography', 'The first note is entirely in lower case. In the second, only the last word is in capitals. How does the changed typography affect the force of the request?', 'please keep the landing CLEAR', 'The sudden emphasis can make a polite request feel like an impatient command even though its words stay the same.', 'Explain how emphasis on the final word changes the tone or urgency of the repeated request.']
]);

passage('postbox', 'I folded the letter for the postbox. I unfolded the letter for one last look. I folded the letter. The last collection rattled away.', [
  ['Repetition', 'How does the pattern of repeated wording show the writer struggling to make a decision?', 'I folded the letter', 'Returning to the opening action creates a cycle of hesitation that lasts until the chance to post the letter has gone.', 'Explain how repeating or reversing the action conveys hesitation as the collection passes.']
]);

passage('lemontree', 'The lemon tree had been gone for a decade. Still, when I unfolded the old drawing of our yard, my tongue stung with the sourness of its fruit.', [
  ['Perception', 'How could the speaker experience a taste while looking at a drawing?', 'my tongue stung with the sourness of its fruit', 'Visual recognition can evoke a taste remembered so vividly that the speaker describes a bodily sensation.', 'Explain how a visual reminder can bring back a vivid taste associated with the lost tree.']
]);

passage('wheelbarrow', 'The neighbours formed two neat lines down the garden path. Someone scattered petals. At the gate the twins lifted a ribbon and waited for the first wheelbarrow of compost.', [
  ['Expectation', 'What kind of occasion does the opening prepare you for? Explain how the writer creates that expectation.', 'Someone scattered petals', 'The arrangement resembles a wedding aisle or ceremonial procession, making an ordinary gardening delivery seem unexpectedly grand.', 'Connect the opening arrangement or actions to a plausible occasion or ceremony.']
]);
