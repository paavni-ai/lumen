// Fictional observations for interpreting ecological data. Each case supports four different tasks.
const items = [];
function study(group, context) {
  let index = 0;
  return (topic, task, answer, detail) => {
    const numeric = typeof answer === 'number';
    items.push({ key: group + '-' + index++, group, topic, stem: context + '\n\n' + task,
      answer: String(answer), type: numeric ? 'numeric' : 'long', marks: numeric ? 1 : 2,
      options: numeric ? { tol: 0.000001 } : [],
      ...(numeric ? { explanation: detail } : { criteria: detail }) });
  };
}

for (const [animal,initial,births,deaths,arrivals,departures,area] of [
  ['wallaby',110,18,9,7,6,10], ['emu',84,12,8,5,9,7], ['wombat',71,11,5,4,1,8],
  ['koala',96,8,10,2,6,12], ['possum',136,24,19,12,3,15], ['bandicoot',180,41,25,8,12,16]
]) {
  const q = study(animal, `A reserve covers ${area} km². Its initial ${animal} population is ${initial}. Over one year there are ${births} births, ${deaths} deaths, ${arrivals} arrivals and ${departures} departures. Assume complete records.`);
  const end = initial + births - deaths + arrivals - departures;
  q('Population balance', 'Find the population at the end of the year.', end,
    `Start at ${initial}, add births and arrivals, and subtract deaths and departures.`);
  q('Migration', arrivals < departures
    ? 'How much would the final count differ from a year with the same births and deaths but no migration? Subtract the no-migration count from the recorded final count.'
    : 'Find net migration in animals. Count arrivals as positive and departures as negative.', arrivals-departures,
    `Subtract ${departures} departures from ${arrivals} arrivals. Leave out births and deaths.`);
  q('Population density', 'Calculate the final average density in animals per square kilometre. Give a decimal if needed.', end/area,
    `Divide the final count of ${end} by ${area} km².`);
  if (end === initial) {
    q('Carrying capacity', 'A manager says the unchanged count proves the reserve is at carrying capacity. Explain how the records undermine that claim.',
      'Births exceeded deaths by four, but net migration was −4. These effects cancelled. A stable total for one year cannot establish how many emus the habitat can support over many years.',
      ['Show how natural increase and net migration offset one another.', 'Explain why a single year cannot establish long-term sustainability.']);
  } else q('Carrying capacity', 'A visitor labels the final count as the carrying capacity. Evaluate this inference and name a useful longer-term observation.',
    `The final count of ${end} is a single observation. The population might be temporarily above or below the sustainable level. Several years of counts alongside information on resources would help.`,
    ['Distinguish an observed count from a sustainable population.', 'Identify relevant evidence across time, such as abundance alongside resource availability.']);
}

for (const [group,place,counts,other,limitation] of [
  ['marsh','marsh birds',[8,8,0,8,8],[20,0,6,4,2],'dense reeds can conceal some species'],
  ['shore','intertidal snails',[18,0,2,2,0,2],[0,6,6,6,6,0],'different tide heights can expose different parts of the shore'],
  ['wood','woodland trees',[0,12,12,12,12],[30,9,0,6,3],'a small plot may miss scattered trees'],
  ['reef','reef fish',[14,3,2,1,0],[5,5,5,0,5],'water clarity affects visibility'],
  ['park','park butterflies',[10,10,10,0,10,0],[28,6,4,0,0,2],'wind can change how many individuals are in flight'],
  ['grass','grassland flowers',[21,0,5,3,1],[8,8,7,7,0],'flowering times affect which species are visible']
]) {
  const q = study(group, `A survey of ${place} uses the same species checklist at two sites. Each entry is the number of individuals of one species. Zero means none were seen. Site A has ${counts.join(', ')}. Site B has ${other.join(', ')}. The surveys cover equal areas.`);
  const observed = list => list.filter(x => x > 0);
  const total = list => list.reduce((a,b) => a+b, 0);
  const dominance = list => 100 * Math.max(...list) / total(list);
  const even = dominance(counts) < dominance(other) ? 'A' : 'B';
  q('Species richness', 'What is the observed species richness at Site B?', observed(other).length,
    `The checklist contains ${other.length} entries. Exclude the ${other.length-observed(other).length} with zero sightings. Summing individuals would measure abundance.`);
  q('Counts and proportions', 'What percentage of all individuals at Site A belong to the most abundant species there? If tied, use any one of the tied species.', dominance(counts),
    `The largest single count is ${Math.max(...counts)} out of ${total(counts)}. Multiply that fraction by 100.`);
  q('Evenness', 'Which site has greater evenness among the species observed there? Compare the distributions using numbers from both sites.',
    `Site ${even} is more even. The counts for observed species are ${observed(counts).join(', ')} at A and ${observed(other).join(', ')} at B. Individuals are distributed more equally across species at ${even}.`,
    [`Identify Site ${even} as more even.`, 'Use numbers from both sites to compare the spread or dominance among observed species.']);
  q('Limits of inference', 'Why might a species be present but missing from a single survey here? Explain the effect on recorded richness.',
    `For instance, ${limitation}. If a species present goes undetected, the observed richness underestimates the true richness.`,
    ['Describe a plausible detection or sampling limitation in this habitat.', 'Explain how a missed species lowers recorded richness.']);
}

for (const [group,producer,herbivore,predator,a,b,c] of [
  ['dune','beach grass','grasshoppers','lizards',10000,1200,120],
  ['alps','alpine herbs','caterpillars','small birds',8000,800,64],
  ['lake','phytoplankton','zooplankton','small fish',20000,3000,360],
  ['river','algae','grazing snails','ducks',5000,400,60],
  ['plain','grasses','rabbits','foxes',16000,1600,80],
  ['kelp','kelp','sea urchins','sea otters',12000,2400,240]
]) {
  const q = study(group, `A simplified food chain runs from ${producer} to ${herbivore} to ${predator}. The energy stored in new biomass over one year is ${a} kJ for ${producer}, ${b} kJ for ${herbivore} and ${c} kJ for ${predator}. Assume each consumer obtains all its food from the preceding level.`);
  q('Energy transfer', 'Express the energy stored in new primary-consumer biomass as a percentage of that stored in new producer biomass.', 100*b/a,
    `Divide ${b} kJ by ${a} kJ and multiply by 100.`);
  q('Energy budgets', 'By how many kJ does energy stored in new primary-consumer biomass exceed that in new secondary-consumer biomass?', b-c,
    `Subtract ${c} kJ from ${b} kJ. The difference need not all be heat.`);
  q('Food webs', 'Identify the primary consumer and explain how its food establishes its position.',
    `The ${herbivore} are primary consumers because they eat the producer, ${producer}, directly.`,
    [`Identify ${herbivore}.`, `Explain the direct feeding link to ${producer}.`]);
  q('Ecosystem change', `If numbers of ${predator} fall, predict one possible indirect effect on ${producer}. Explain the intermediate step.`,
    `Fewer ${predator} could allow more ${herbivore} to survive. Greater grazing could then reduce the biomass of ${producer}, assuming other conditions remain similar.`,
    [`Link lower predation to a possible increase in ${herbivore}.`, 'Explain how increased grazing could reduce producer biomass.']);
}

for (const [group,measure,unit,early,late,factor,other] of [
  ['calls','frog calls','calls per hour',20,32,'rainfall','changes in the number of frogs calling'],
  ['flight','bird visits','visits per hour',50,35,'visitor noise','seasonal migration'],
  ['cover','seagrass area','square metres',80,60,'boat traffic','a period of severe storms'],
  ['nest','active nests','nests per hectare',12,18,'tree cover','changes in food supply'],
  ['bloom','flowering shrubs','shrubs per plot',24,30,'sunlight','seasonal differences in flowering'],
  ['tracks','animal tracks','tracks per kilometre',40,16,'foot traffic','rain erasing earlier tracks']
]) {
  const q = study(group, `A chart of ${measure} at one location uses this key. Open circles mark the start and filled circles mark the end. The filled circle shows ${late} and the open circle shows ${early}, both in ${unit}. Over the same period, ${factor} increases. Only the start and end dates were observed.`);
  const change = late - early;
  q('Reading a key', `Find the signed change in ${unit}. Use the final value minus the initial value.`, change,
    `The change is ${late} − ${early} in the stated units.`);
  q('Relative change', 'Calculate the signed percentage change relative to the initial observation. Enter a number without a percent sign.', 100*change/early,
    `Divide the change of ${change} by the initial value ${early}, then multiply by 100.`);
  q('Correlation and causation', `Evaluate the claim that ${factor} was the only reason for the change in ${measure}.`,
    `Two observations cannot isolate the effect of ${factor}. For example, ${other} could also influence the result.`,
    ['Explain why the observations do not isolate a cause.', 'Give a plausible competing explanation relevant to the observation.']);
  q('Evidence from a source', 'Write a one-sentence comparison using the numbers and units. Then explain whether a steady trend has been demonstrated.',
    `The value for ${measure} ${change > 0 ? 'rose' : 'fell'} from ${early} to ${late} ${unit}. The two readings cannot tell us whether the value fluctuated in between.`,
    ['Compare both values, direction and units accurately.', 'Explain why the intermediate pattern cannot be established.']);
}

for (const [group,feature,habitat,benefit,cost] of [
  ['birds','a deeper beak','an island with hard seeds','cracking hard seeds more easily','less efficient handling of very small seeds'],
  ['fur','thicker fur','a cold mountain valley','reduced heat loss during cold nights','overheating during warm periods'],
  ['roots','deeper roots','a dry grassland','access to water below the dry surface','more resources invested in root growth'],
  ['leaf','smaller leaves','a windy hillside','less exposed surface area per leaf','reduced light interception per leaf'],
  ['feet','broader feet','a snowy forest','spreading body weight over soft snow','less agility on narrow branches'],
  ['colour','pale plumage','a sandy beach','better concealment against pale sand','greater visibility against dark rock']
]) {
  const q = study(group, `In ${habitat}, some members of a population have ${feature}. The difference is inherited. One proposed advantage is ${benefit}.`);
  q('Adaptation and variation', 'Explain why the inherited difference might become more common across generations.',
    `If ${benefit} helps individuals leave more surviving offspring, those offspring may inherit the feature. Its frequency can then increase over generations.`,
    ['Link the possible benefit to a difference in reproductive success.', 'Explain inheritance and a population-level change over generations.']);
  q('Trade-offs', 'Propose a potential cost of this feature and explain why its advantage might depend on environmental conditions.',
    `One possible cost is ${cost}. If conditions change, that cost could outweigh the benefit of ${benefit}.`,
    ['Give a plausible cost specific to the feature.', 'Connect the balance of costs and benefits to differing conditions.']);
  if (['fur', 'roots', 'feet'].includes(group)) {
    q('Natural selection', 'Suppose the feature improves survival but both groups leave the same average number of surviving offspring. Does survival alone predict that the feature will spread? Explain.',
      `No. Although ${feature} could improve survival, both groups contribute equally per individual to the next generation. The observations give no reproductive advantage that would favour the feature by natural selection.`,
      ['Distinguish survival of individuals from their reproductive success.', 'Explain why equal reproductive success gives no evidence of selection favouring the feature.']);
  } else q('Natural selection', 'Someone says that individuals developed this inherited feature because they needed it. Correct the reasoning.',
    `The population already varies. Individuals with ${feature} may leave more offspring under these conditions, changing the population over generations without a purposeful change in each individual.`,
    ['Identify variation already present in the population.', 'Explain selection through differences in reproduction rather than need.']);
  q('Evaluating evidence', 'What comparison would help assess whether the feature gives a reproductive advantage in this habitat? Explain why the presence of the feature alone is insufficient.',
    `Compare the mean number of surviving offspring per individual in groups with and without the feature in similar conditions. Its presence alone cannot show that ${benefit} increased reproductive success.`,
    ['Specify a relevant comparison between the two groups.', 'Explain why reproductive success matters to the claim.']);
}

module.exports = items;
