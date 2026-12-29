// Fictional markets and simplified classroom models. All dollar values are illustrative.
const { items, source } = require('./numerical')();
module.exports = items;

const market = 'Demand and supply';
source('bikes', market, 'In a bike hire market, daily demand is Qd = 140 − 4P and daily supply is Qs = 20 + 2P, where P is dollars per hire.', [
  ['Find the equilibrium price in dollars.',20,'Equate demand and supply. Collect terms to get 120 = 6P.'],
  ['Find daily equilibrium hires.',60,'Insert the equilibrium price of 20 into 20 + 2P.'],
  ['Find excess demand in hires at a price of $15.',30,'At $15 demand is 80 and supply is 50. Subtract supply from demand.'],
  ['Find excess supply in hires at a price of $25.',30,'At $25 supply is 70 and demand is 40. Subtract demand from supply.'],
  ['Find equilibrium daily spending in dollars.',1200,'At the clearing price of $20, 60 hires occur. Multiply price by quantity.']
]);
source('shift', market, 'A market starts with Qd = 100 − 2P and Qs = 10 + P. Demand then rises by 15 units at every price. P is in dollars per unit.', [
  ['Find the original equilibrium price in dollars.',30,'Set 100 − 2P equal to 10 + P, so 3P equals 90.'],
  ['At the old equilibrium price, how many units are demanded after the shift?',55,'Add 15 units to the old quantity of 40.'],
  ['Find the new equilibrium price in dollars.',35,'The new equation is 115 − 2P = 10 + P. Divide 105 by three.'],
  ['Find the change in equilibrium units sold.',5,'Supply rises from 10 + 30 to 10 + 35 as the price changes.'],
  ['By how many dollars does total market spending rise?',375,'Compare new spending of 35 × 45 with original spending of 30 × 40.']
]);
source('tickets', market, 'A venue has exactly 200 tickets and supplies all of them at any positive price. Demand is Qd = 500 − 10P, where P is dollars per ticket. A price ceiling of $20 is introduced.', [
  ['Find the uncapped clearing price in dollars.',30,'Set demand equal to capacity, 500 − 10P = 200.'],
  ['Find the number of tickets demanded at the ceiling.',300,'Insert 20 into 500 − 10P.'],
  ['How many tickets short is supply at the ceiling?',100,'Demand is 300 at the ceiling, but only 200 tickets exist. Subtract.'],
  ['Find ticket revenue in dollars if all tickets sell at the ceiling.',4000,'Only 200 tickets can sell. Multiply that quantity by 20.'],
  ['Find the revenue reduction in dollars compared with uncapped clearing.',2000,'The price falls $10 with the same quantity sold. Multiply 10 by 200.']
]);
source('floor', market, 'For pears, Qd = 180 − 3P and Qs = 20 + P in crates. A floor price of $50 per crate applies. A public agency buys all unsold crates at the floor.', [
  ['Find the clearing price in dollars without the floor.',40,'Solve 180 − 3P = 20 + P by dividing 160 by four.'],
  ['Find private demand in crates at the floor.',30,'Substitute the floor price into 180 − 3 × 50.'],
  ['Find crates supplied at the floor.',70,'Use the supply equation 20 + 50.'],
  ['How many crates does the agency buy?',40,'Subtract private purchases of 30 from the 70 crates supplied.'],
  ['Find agency spending in dollars.',2000,'The agency buys the 40-crate surplus at $50 per crate.']
]);

const elasticity = 'Elasticity';
source('bus', elasticity, 'A bus fare rises from $2 to $2.50 and daily journeys fall from 1000 to 900. Use initial values as percentage bases and assume other influences are unchanged.', [
  ['Find the fare increase as a percentage.',25,'Divide the $0.50 change by the initial $2 and multiply by 100.'],
  ['Find the signed percentage change in journeys.',-10,'Compute (900 − 1000)/1000 × 100.'],
  ['Find signed price elasticity of demand.',-0.4,'Divide the quantity change of −10% by the price change of 25%.'],
  ['Find new daily fare revenue in dollars.',2250,'Multiply the new fare, $2.50, by 900 journeys.'],
  ['Find the percentage rise in daily revenue.',12.5,'Revenue rises $250 from $2000. Divide 250 by 2000 and multiply by 100.']
]);
source('midpoint', elasticity, 'The price of a pass rises from $8 to $12 as purchases fall from 150 to 90. Use midpoint percentage changes for elasticity.', [
  ['Find the average quantity used as the midpoint base.',120,'Add the original 150 and final 90, then halve.'],
  ['Find the midpoint price increase as a percentage.',40,'Divide the $4 increase by the midpoint price of $10 and convert to percent.'],
  ['Find the signed midpoint percentage change in quantity.',-50,'Divide −60 by the average of 150 and 90, then multiply by 100.'],
  ['Find the absolute value of midpoint demand elasticity.',1.25,'Divide the quantity change magnitude of 50% by 40%.'],
  ['Find the signed change in revenue in dollars.',-120,'Subtract original revenue 8 × 150 from final revenue 12 × 90.']
]);
source('income', elasticity, 'Monthly income rises from $2000 to $2200. Monthly purchases of X rise from 40 to 46 and Y fall from 20 to 19. Prices stay fixed. Use initial values as bases.', [
  ['Find the income growth rate as a percentage.',10,'Divide the gain of $200 by $2000 and multiply by 100.'],
  ['Find the percentage increase in X purchases.',15,'Six extra units compared with 40 gives 100 × 6/40.'],
  ['Find income elasticity for X.',1.5,'Divide the 15% quantity increase by the 10% income rise.'],
  ['Find signed income elasticity for Y.',-0.5,'A fall of one from 20 is −5%. Divide by the income change of 10%.'],
  ['If the same X elasticity applies to a separate 4% income rise, predict the percentage change in X.',6,'Multiply the given income increase of 4% by elasticity 1.5.']
]);
source('cross', elasticity, 'The price of A falls 20%. With all other determinants fixed, demand for B rises from 60 to 72 units and demand for C falls from 100 to 90. Use initial values as bases.', [
  ['Find the signed percentage change in B demand.',20,'Compute 100 × (72 − 60)/60.'],
  ['Find the cross-price elasticity of B with respect to A.',-1,'Divide B’s positive 20% quantity change by A’s negative 20% price change.'],
  ['Find the signed percentage change in C demand.',-10,'Compare the decrease of 10 units with the initial 100.'],
  ['Find the cross-price elasticity of C with respect to A.',0.5,'Divide C’s −10% demand change by A’s −20% price change.'],
  ['Assuming the same elasticities, predict the percentage change in C demand if A’s price rises 6%.',3,'Multiply the new price change of 6% by C’s cross-price elasticity of 0.5.']
]);

const firm = 'Costs and production';
source('bakery', firm, 'A bakery has daily fixed costs of $120 and a constant variable cost of $3 per loaf. It bakes and sells 80 loaves for $5 each.', [
  ['Find total variable cost in dollars.',240,'Multiply the cost per loaf of $3 by output of 80.'],
  ['Find total cost in dollars.',360,'Add $120 of fixed costs to $240 of variable costs.'],
  ['Find average total cost per loaf in dollars.',4.5,'Divide total daily costs of $360 by the 80 loaves.'],
  ['Find daily profit in dollars.',40,'Subtract total cost of $360 from revenue of 80 × $5.'],
  ['How many loaves must sell to break even at these prices?',60,'Each loaf contributes $2 towards fixed cost. Divide $120 by $2.']
]);
source('output', firm, 'A workshop produces 0, 8, 20, 30 and 36 stools per day using 0, 1, 2, 3 and 4 workers respectively. Each worker costs $60 per day. Other costs are fixed.', [
  ['Find the marginal product of the second worker in stools.',12,'Subtract the output of one worker, 8, from that of two, 20.'],
  ['Find average product with three workers in stools per worker.',10,'Divide the 30 stools produced by three workers.'],
  ['Which numbered worker first has a smaller marginal product than the worker before?',3,'Successive additions are 8, 12, 10 and 6 stools. The first fall occurs from 12 to 10.'],
  ['Find the incremental labour cost per extra stool from adding the fourth worker in dollars.',10,'The fourth worker adds six stools for $60. Divide 60 by six.'],
  ['Find daily labour cost at output of 20 stools in dollars.',120,'The schedule associates 20 stools with two workers. Multiply by $60.']
]);
source('costs', firm, 'Total costs at outputs 0, 10, 20 and 30 units are $90, $150, $200 and $290. All units sell for $8 each.', [
  ['Find fixed cost in dollars.',90,'Read total cost at zero output, when variable costs vanish.'],
  ['Find variable cost of 20 units in dollars.',110,'Remove the fixed $90 from total cost of $200.'],
  ['Find average incremental cost per unit in dollars from 10 to 20 units.',5,'Divide the cost difference $200 − $150 by ten extra units.'],
  ['Find signed profit in dollars at 30 units.',-50,'Subtract $290 from sales revenue of 30 × $8.'],
  ['Which listed output gives the highest profit or smallest loss?',20,'Profits in increasing output order are −90, −70, −40 and −50 dollars. Locate the largest.']
]);
source('choice', firm, 'A student has 12 hours for paid tasks. Editing one report takes 3 hours and earns $54. Making one poster takes 2 hours and earns $32. Tasks can be repeated and only completed tasks earn money.', [
  ['Find the maximum number of reports.',4,'Allocate 12 hours to tasks taking three hours each.'],
  ['Find the maximum number of posters.',6,'Divide the available 12 hours by two hours per poster.'],
  ['How many posters are forgone by making two reports instead of using all the time on posters?',3,'Two reports use six hours, enough for three posters.'],
  ['Find total earnings in dollars with two reports and three posters.',204,'Add earnings from both tasks, 2 × 54 + 3 × 32.'],
  ['Find the maximum possible earnings in dollars.',216,'Reports earn $18 per hour against $16 for posters. All 12 hours fit four reports exactly.']
]);

const policy = 'Market interventions';
source('tax', policy, 'Before a per-unit tax, a market sells 100 units at $10. After the tax, buyers pay $13, sellers keep $8 per unit and sales are 80 units.', [
  ['Find the tax in dollars per unit.',5,'The gap between buyer and seller prices is 13 − 8.'],
  ['How much of the tax in dollars per unit is borne by buyers?',3,'Compare the buyer price of $13 with the original $10.'],
  ['Find the percentage of the per-unit tax borne by sellers.',40,'Sellers lose $2 of each $5 tax. Express 2/5 as a percentage.'],
  ['Find total tax receipts in dollars.',400,'Multiply the $5 wedge by the 80 units still traded.'],
  ['Assuming linear curves and no externalities, find deadweight loss in dollars.',50,'The lost-trade triangle has base 100 − 80 and height 5. Halve their product.']
]);
source('subsidy', policy, 'A subsidy increases trades from 50 to 70. The original price was $14. Buyers now pay $11 and sellers receive $16 including the subsidy.', [
  ['Find the subsidy per unit in dollars.',5,'The subsidy fills the difference between $16 received and $11 paid.'],
  ['Find the fall in buyer price per unit in dollars.',3,'Compare the original price 14 with the new price 11.'],
  ['Find the rise in seller receipts per unit in dollars.',2,'Subtract the original 14 from the new receipt of 16.'],
  ['Find the total subsidy cost in dollars.',350,'The subsidy covers all 70 units at $5 each.'],
  ['Find the percentage rise in quantity traded.',40,'Compare 20 extra trades with 50 original trades and multiply by 100.']
]);
source('external', policy, 'For a fictional market, marginal private cost is $4 per unit, marginal external cost is $2 and marginal benefit is 16 − Q dollars. There are no external benefits.', [
  ['Find marginal social cost in dollars per unit.',6,'Add the $2 external cost to the $4 private cost.'],
  ['Find the unregulated competitive quantity.',12,'Set marginal benefit 16 − Q equal to private cost 4.'],
  ['Find the socially efficient quantity.',10,'Set 16 − Q equal to social cost 6.'],
  ['Find total external cost at the unregulated quantity in dollars.',24,'Multiply constant external cost of $2 by 12 units.'],
  ['Find the welfare gain in dollars from moving to the efficient quantity.',2,'The excess-output triangle has width 12 − 10 and height 2. Halve their product.']
]);
source('surplus', policy, 'A linear demand curve meets the price axis at $30. A linear supply curve meets it at $6. They intersect at $18 and 40 units.', [
  ['Find consumer surplus in dollars.',240,'The triangle above price has height 30 − 18 and base 40. Halve their product.'],
  ['Find producer surplus in dollars.',240,'The triangle below price has height 18 − 6 and base 40. Halve their product.'],
  ['Find total gains from trade in dollars.',480,'Add the buyer and seller surplus triangles of $240 each.'],
  ['Find total buyer spending in dollars.',720,'Use the rectangle of price times quantity, 18 × 40.'],
  ['Find total willingness to pay in dollars for the traded units.',960,'Add spending of $720 to consumer surplus of $240.']
]);

const national = 'National accounts';
source('spending', national, 'Annual spending in billions of dollars is household consumption 420, investment 110, public purchases 140, exports 90 and imports 80. Government transfers of 35 are separate.', [
  ['Find net exports in billions of dollars.',10,'Subtract imports of 80 from exports of 90.'],
  ['Find domestic final expenditure before net exports in billions of dollars.',670,'Add consumption, investment and public purchases. Transfers do not purchase current output.'],
  ['Find GDP by the expenditure approach in billions of dollars.',680,'Combine 420 + 110 + 140 + 90 − 80. Avoid adding transfers separately.'],
  ['If imports rise by 20 with other components fixed, find new GDP in billions of dollars.',660,'The spending identity subtracts imports. Reduce the original 680 by 20.'],
  ['Find consumption as a percentage of GDP.',420/680*100,'Divide consumption of 420 by GDP of 680 then multiply by 100.']
]);
source('chain', national, 'A grower sells grain to a mill for $100. The mill sells flour to a bakery for $160. The bakery sells bread to households for $250. These are the only purchases of intermediate inputs.', [
  ['Find the grower’s value added in dollars.',100,'No intermediate inputs were purchased by the grower. Count the whole sale.'],
  ['Find value added at the mill in dollars.',60,'Subtract the cost of grain from the flour sale, 160 − 100.'],
  ['Find value added at the bakery in dollars.',90,'Subtract the flour purchase of $160 from bread sales of $250.'],
  ['Find the total GDP contribution of this chain in dollars.',250,'Sum the three value-added amounts, 100 + 60 + 90.'],
  ['By how many dollars would adding all three sales overstate GDP?',260,'The two intermediate sales of $100 and $160 are already in the bread price. Add them.']
]);
source('outputindex', national, 'A one-good economy produces 1000 units at $4 each in the base year. This year it produces 1100 units at $5 each.', [
  ['Find base-year nominal GDP in dollars.',4000,'Multiply the base quantity by the base price, 1000 × 4.'],
  ['Find current nominal GDP in dollars.',5500,'Multiply 1100 units by the current $5 price.'],
  ['Find current real GDP in base-year dollars.',4400,'Value current output at the base price, 1100 × 4.'],
  ['Find real GDP growth as a percentage.',10,'The increase in real output is 100 units over 1000 initial units. Convert to percent.'],
  ['Find this year’s GDP deflator with a base of 100.',125,'Divide nominal GDP of 5500 by real GDP of 4400 and multiply by 100.']
]);
source('population', national, 'Real GDP rises from $120 billion to $132 billion. Population rises from 6 million to 6.4 million over the same period.', [
  ['Find initial real GDP per person in dollars.',20000,'Divide 120 billion dollars by six million people. A billion is 1000 million.'],
  ['Find final real GDP per person in dollars.',20625,'Divide 132,000 million dollars by 6.4 million people.'],
  ['Find the increase in real GDP per person in dollars.',625,'Subtract the initial $20,000 from the final $20,625.'],
  ['Find growth in real GDP per person as a percentage.',3.125,'Divide the per-person rise of $625 by $20,000 and multiply by 100.'],
  ['Find the percentage growth of population.',0.4/6*100,'Population grows by 0.4 million from six million. Express 0.4/6 as a percentage.']
]);

const labour = 'Labour markets';
source('workforce', labour, 'In a town, 800 people are of working age. There are 540 employed people and 60 people without work who are available and actively seeking a job. Everyone else is outside the labour force.', [
  ['Find the labour force size.',600,'Add employed people and active available jobseekers, 540 + 60.'],
  ['Find the number outside the labour force.',200,'Subtract the labour force of 600 from the working-age population of 800.'],
  ['Find the labour force participation rate as a percentage.',75,'Divide 600 participants by 800 working-age residents and multiply by 100.'],
  ['Find the unemployment rate as a percentage.',10,'Use the labour force as denominator, 100 × 60/600.'],
  ['Find the employment-to-working-age-population ratio as a percentage.',67.5,'Divide 540 employed residents by the working-age population of 800. Convert to percent.']
]);
source('search', labour, 'Initially 900 people work and 100 are unemployed. Then 40 unemployed people stop searching and leave the labour force. Another 20 unemployed people find jobs. No one else changes status.', [
  ['Find final employment.',920,'Add the 20 new jobholders to 900 workers.'],
  ['Find final unemployment in people.',40,'Subtract both the 40 departures and 20 hires from the initial 100.'],
  ['Find final labour force size.',960,'Hires remain in the labour force. Only the 40 people leaving reduce the initial 1000.'],
  ['Find the final unemployment rate as a percentage.',40/960*100,'Divide 40 continuing jobseekers by the new labour force of 960 and convert to percent.'],
  ['Find the drop in the unemployment rate in percentage points.',10-40/960*100,'Subtract the new percentage 100 × 40/960 from the initial 10%.']
]);
source('productivity', labour, 'A factory initially uses 10 workers for 8 hours each to make 400 units. After a change, 12 workers each work 7 hours to make 504 units.', [
  ['Find initial output per labour hour.',5,'Divide 400 units by 10 × 8 hours.'],
  ['Find final total labour hours.',84,'Multiply 12 workers by seven hours each.'],
  ['Find final output per labour hour.',6,'Divide 504 units by 84 labour hours.'],
  ['Find the percentage increase in hourly productivity.',20,'Output per hour rises from five to six. Divide the change by five and convert to percent.'],
  ['Find the percentage increase in total output.',26,'Compare the increase of 104 units with the original 400 and multiply by 100.']
]);
source('wages', labour, 'A worker’s hourly wage rises from $20 to $22. The consumer price index rises from 100 to 105. Weekly hours stay at 30.', [
  ['Find initial weekly pay in dollars.',600,'Multiply the original $20 hourly rate by 30 hours.'],
  ['Find final weekly pay in current dollars.',660,'Multiply $22 by the unchanged 30 hours.'],
  ['Find nominal hourly wage growth as a percentage.',10,'Express the $2 rise as a percentage of $20.'],
  ['Find the final hourly wage in base-period dollars.',22/1.05,'Deflate the current $22 wage by the price index ratio 105/100.'],
  ['Find exact real wage growth as a percentage before rounding.',(1.1/1.05-1)*100,'Divide the wage growth factor 1.10 by the price factor 1.05, subtract one and convert to percent.']
]);

const prices = 'Prices and expenditure';
source('basket', prices, 'A fixed basket contains four loaves and two cartons. Base prices are $3 per loaf and $4 per carton. Current prices are $4 and $5 respectively.', [
  ['Find the cost of the base basket in base-period dollars.',20,'Multiply quantities by base prices and sum, 4 × 3 + 2 × 4.'],
  ['Find current basket cost in dollars.',26,'Use current prices with fixed quantities, 4 × 4 + 2 × 5.'],
  ['Find the current basket index on base 100.',130,'Divide current cost 26 by base cost 20 and multiply by 100.'],
  ['Find the percentage rise in basket cost.',30,'The cost rises by $6 against a $20 base. Compute 100 × 6/20.'],
  ['What percentage of base-period expenditure was on loaves?',60,'The loaves cost $12 of the $20 basket. Convert 12/20 to percent.']
]);
source('cpi', prices, 'A price index is 120 in year one, 126 in year two and 129.15 in year three. Its base is 100.', [
  ['Find the index-point increase from year one to year two.',6,'Subtract the initial reading of 120 from 126.'],
  ['Find year-two inflation as a percentage.',5,'Divide the six-point increase by 120 and multiply by 100.'],
  ['Find year-three inflation as a percentage.',2.5,'Divide the increase 129.15 − 126 by 126 and multiply by 100.'],
  ['Find cumulative inflation from year one to year three as a percentage.',7.625,'Divide 129.15 by 120, subtract one, then multiply by 100.'],
  ['How many percentage points lower is year-three inflation than year-two inflation?',2.5,'Subtract the new inflation rate of 2.5% from the earlier 5%.']
]);
source('household', prices, 'Household disposable income rises from $800 to $1000 per week. Consumption rises from $700 to $850. The remainder is saved.', [
  ['Find initial weekly saving in dollars.',100,'Subtract the initial consumption of $700 from income of $800.'],
  ['Find final weekly saving in dollars.',150,'Subtract final consumption of $850 from income of $1000.'],
  ['Find the marginal propensity to consume as a decimal.',0.75,'Divide the $150 consumption change by the $200 income change.'],
  ['Find the marginal propensity to save as a decimal.',0.25,'Saving rises by $50 while income rises by $200. Divide the two changes.'],
  ['Find the final average propensity to consume as a decimal.',0.85,'Use levels rather than changes. Divide 850 by 1000.']
]);
source('multiplier', prices, 'In a simplified closed economy without taxes or imports, households consume 80% of each extra dollar of income. Prices are fixed. Autonomous spending rises by $50 million.', [
  ['Find the marginal saving fraction as a decimal.',0.2,'Subtract the consumption fraction 0.8 from one.'],
  ['Find the simple spending multiplier.',5,'Divide one by the marginal leakage fraction 0.2.'],
  ['Find extra consumption in the first induced round in millions of dollars.',40,'Apply 0.8 to the initial $50 million injection.'],
  ['Find extra consumption in the second induced round in millions of dollars.',32,'Apply 0.8 again to the first induced round of $40 million.'],
  ['Find the eventual increase in income in millions of dollars.',250,'Multiply the initial 50 by the multiplier 1/(1 − 0.8).']
]);

const trade = 'Trade and exchange';
source('islands', trade, 'With all its resources, Island A can make 60 baskets or 30 mats. Island B can make 40 baskets or 40 mats. Each has a straight production frontier.', [
  ['Find A’s opportunity cost of a mat in baskets.',2,'Divide the 60 baskets forgone by the 30 mats gained.'],
  ['Find B’s opportunity cost of a basket in mats.',1,'The frontier trades 40 mats for 40 baskets. Divide 40 by 40.'],
  ['How many baskets can A make while producing 12 mats?',36,'Each mat costs two baskets. Subtract 12 × 2 from 60.'],
  ['How many mats can B make while producing 15 baskets?',25,'B gives up one mat per basket, leaving 40 − 15.'],
  ['If A imports 10 mats for 15 baskets, how many baskets does it save versus producing those mats?',5,'Making ten mats costs A twenty baskets. Subtract the trade cost of fifteen.']
]);
source('exchange', trade, 'One unit of currency X buys 0.8 units of currency Y. It later buys 0.9 Y. Ignore fees and assume prices in the producer’s currency stay fixed.', [
  ['How many Y initially buy 100 X?',80,'Multiply 100 X by 0.8 Y per X.'],
  ['How many X initially buy a product priced at 72 Y?',90,'Divide 72 Y by 0.8 Y per X.'],
  ['How many X buy the same 72 Y product at the new rate?',80,'Divide 72 by the new rate of 0.9.'],
  ['Find the percentage appreciation of X measured in Y.',12.5,'Divide the rise of 0.1 Y by the initial 0.8 Y and convert to percent.'],
  ['By how many Y does the foreign cost of a 150 X export rise?',15,'Multiply the fixed export price of 150 X by the rate change of 0.1 Y per X.']
]);
source('current', trade, 'Annual international flows in millions of dollars are goods exports 180, goods imports 210, service exports 80, service imports 40, net primary income −25 and net secondary income +5.', [
  ['Find the signed goods balance in millions of dollars.',-30,'Subtract goods imports of 210 from goods exports of 180.'],
  ['Find the signed services balance in millions of dollars.',40,'Subtract services imports of 40 from exports of 80.'],
  ['Find the signed balance on goods and services in millions of dollars.',10,'Combine the goods deficit of 30 and services surplus of 40.'],
  ['Find the signed current account balance in millions of dollars.',-10,'Add both income flows to net exports, 10 − 25 + 5.'],
  ['By how many millions of dollars would service exports alone need to rise to balance the current account?',10,'A current account deficit of 10 requires an equal increase in export receipts.']
]);
source('tariff', trade, 'A small economy faces a world price of $10. Domestic demand is 100 units and supply 30. A $2 tariff raises domestic price by the full $2. Demand becomes 90 and supply 40.', [
  ['Find original imports in units.',70,'Subtract domestic supply 30 from domestic demand 100.'],
  ['Find imports after the tariff in units.',50,'Subtract new domestic output of 40 from demand of 90.'],
  ['Find tariff receipts in dollars.',100,'Multiply $2 per imported unit by 50 remaining imports.'],
  ['Find the signed change in domestic consumer spending in dollars.',80,'Compare 90 × $12 after the tariff with 100 × $10 before.'],
  ['With linear demand and supply and no other distortions, find national deadweight loss in dollars.',20,'Add the two triangles. Their combined base is the 20-unit import reduction and their height is $2. Halve the product.']
]);
