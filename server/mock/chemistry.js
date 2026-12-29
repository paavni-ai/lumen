const { items, source } = require('./numerical')();
module.exports = items;

const atoms = 'Atomic structure';
source('chloride', atoms, 'A chlorine-37 atom has atomic number 17. It gains one electron to form a chloride ion.', [
  ['How many protons does the ion contain?',17,'The atomic number counts protons. Electron transfer leaves the nucleus unchanged.'],
  ['How many neutrons does this nucleus contain?',20,'Subtract 17 protons from the total of 37 nucleons.'],
  ['How many electrons does the chloride ion contain?',18,'The neutral atom had 17 electrons and gains one.'],
  ['What is the signed charge of the ion in elementary charge units?',-1,'Combine 17 positive charges with 18 negative charges.'],
  ['How many outer-shell electrons does the ground-state ion have?',8,'Fill 18 electrons in shells of 2, 8 and 8. Read the last shell.']
]);
source('isotopes', atoms, 'A fictional sample contains 300 atoms of isotope X-10 and 100 atoms of X-11. Both have five protons. Use mass numbers as approximate masses in u.', [
  ['What percentage of the atoms are X-11?',25,'Divide 100 by all 400 atoms and multiply by 100.'],
  ['Find the mean mass per atom in u.',10.25,'Divide the total 300 × 10 + 100 × 11 by 400.'],
  ['How many neutrons occur in all the X-10 nuclei?',1500,'Each has 10 − 5 neutrons. Multiply by 300 nuclei.'],
  ['How many protons occur across the whole sample?',2000,'Both isotopes have atomic number five. Multiply by 400 atoms.'],
  ['How many extra X-11 atoms would make the two isotopes equally abundant?',200,'Match the 300 X-10 atoms by adding the difference 300 − 100.']
]);
source('ion', atoms, 'An ion with charge +2 has 10 electrons and 12 neutrons.', [
  ['Find the number of protons.',12,'Two more positive charges than electrons gives 10 + 2 protons.'],
  ['Find the mass number.',24,'Add 12 protons and 12 neutrons. Electrons do not count as nucleons.'],
  ['How many electrons would the neutral atom have?',12,'A neutral atom has one electron per proton, so add two electrons back.'],
  ['How many occupied electron shells does the neutral ground-state atom have?',3,'The neutral arrangement is 2, 8, 2. Count the occupied shells.'],
  ['How many electrons have 8 neutral atoms lost in forming 8 such ions?',16,'Each +2 ion has lost two electrons. Multiply by eight.']
]);
source('shells', atoms, 'Two neutral ground-state atoms A and B have electron shell populations (2, 8, 1) and (2, 6). Assume A loses one electron and B gains two in their compound.', [
  ['Find the atomic number of A.',11,'Add the shell populations 2 + 8 + 1. Neutrality equates this to proton count.'],
  ['How many electrons are in the outer shell of neutral B?',6,'Read the last occupied shell of (2, 6).'],
  ['How many A ions balance one B ion?',2,'Two charges of +1 balance a single charge of −2.'],
  ['How many electrons does each resulting B ion contain?',10,'Add the two gained electrons to the original 2 + 6.'],
  ['How many electrons in total are present in one neutral formula unit?',30,'Two A ions and one B ion each have ten electrons after transfer.']
]);

const composition = 'Formulae and composition';
source('carbonate', composition, 'For calcium carbonate, CaCO₃, use molar masses Ca 40, C 12 and O 16 in g/mol.', [
  ['Find its molar mass in g/mol.',100,'Add contributions 40 + 12 + 3 × 16.'],
  ['What percentage by mass is oxygen?',48,'Three oxygens contribute 48 g in each 100 g of compound.'],
  ['Find the mass of calcium in 75 g of pure compound in g.',30,'Multiply the sample mass by the calcium mass fraction, 40/100.'],
  ['Find the amount of compound in 25 g in mol.',0.25,'Divide 25 g by the formula molar mass of 100 g/mol.'],
  ['Find moles of oxygen atoms in 50 g of compound.',1.5,'Half a mole of formula units contains three times that amount of oxygen atoms.']
]);
source('hydrate', composition, 'A crystalline hydrate has formula MX·nH₂O. One sample contains 8 g of dry MX and 4.5 g of water. Molar masses are 160 g/mol for MX and 18 g/mol for water.', [
  ['Find the total mass in g.',12.5,'Add the dry salt contribution of 8 g and 4.5 g of water.'],
  ['Find the amount of dry salt in mol.',0.05,'Divide 8 g by 160 g/mol.'],
  ['Find the amount of water in mol.',0.25,'Divide 4.5 g by 18 g/mol.'],
  ['Find n in the hydrate formula.',5,'Divide moles of water by moles of salt, 0.25/0.05.'],
  ['Find percentage water by mass.',36,'Compare water to the complete sample, 100 × 4.5/12.5.']
]);
source('empirical', composition, 'A 30 g compound contains only carbon, hydrogen and oxygen. Carbon contributes 12 g and hydrogen 2 g. Use molar masses C 12, H 1 and O 16 g/mol. Molecular molar mass is 180 g/mol.', [
  ['Find the mass of oxygen in g.',16,'Subtract carbon and hydrogen masses from the whole, 30 − 12 − 2.'],
  ['Find the ratio of H atoms to C atoms as a number.',2,'Divide 2/1 mol of H by 12/12 mol of C.'],
  ['Find the empirical formula mass in u.',30,'The mole ratio C:H:O is 1:2:1. Sum 12 + 2 + 16.'],
  ['Find the number of carbon atoms per molecule.',6,'Divide the molecular molar mass 180 by 30. Each empirical unit contributes one carbon.'],
  ['How many atoms of all elements are in each molecule?',24,'The molecule has six CH₂O units. Each unit contains four atoms.']
]);
source('sulfate', composition, 'Aluminium sulfate is Al₂(SO₄)₃. Use molar masses Al 27, S 32 and O 16 g/mol. Assume complete dissociation into Al³⁺ and SO₄²⁻ ions in water.', [
  ['How many oxygen atoms are in one formula unit?',12,'Each of three sulfate groups contains four oxygen atoms.'],
  ['Find molar mass in g/mol.',342,'Combine the groups as 2 × 27 + 3 × (32 + 4 × 16).'],
  ['How many moles of sulfate ions form from 0.4 mol of salt?',1.2,'The formula gives three sulfate ions per unit. Multiply 0.4 by three.'],
  ['Find moles of aluminium ions from 34.2 g of salt.',0.2,'Divide by 342 g/mol to get 0.1 mol, then double for the two aluminium ions.'],
  ['Find total moles of ions from 0.6 mol of salt.',3,'Each formula unit supplies two cations and three anions. Multiply 0.6 by five.']
]);

const amounts = 'Amounts of substance';
source('water', amounts, 'A water sample has mass 36 g. Use H₂O molar mass 18 g/mol and 6.02 × 10²³ particles per mole.', [
  ['Find the amount of water in mol.',2,'Divide the mass 36 g by 18 g/mol.'],
  ['How many molecules are present, in units of 10²³ molecules?',12.04,'Each of two moles contains 6.02 units of 10²³ molecules.'],
  ['Find moles of hydrogen atoms.',4,'Two H atoms occur per molecule. Double the two moles of molecules.'],
  ['Find moles of all atoms.',6,'Each H₂O molecule contains three atoms. Multiply two moles by three.'],
  ['How many grams would contain 3.01 × 10²³ water molecules?',9,'This is half of one mole, so halve the molar mass of 18 g/mol.']
]);
source('equalmass', amounts, 'Separate samples contain 44 g of CO₂ and 44 g of He. Molar masses are 44 and 4 g/mol respectively. Both are ideal gases at the same temperature and pressure.', [
  ['Find the amount of helium in mol.',11,'Divide the helium mass by 4 g/mol.'],
  ['Find the amount of carbon dioxide in mol.',1,'A mass of 44 g contains exactly one 44 g/mol unit.'],
  ['Find the helium volume divided by the CO₂ volume.',11,'At equal temperature and pressure, volumes follow mole counts. Divide 11 by 1.'],
  ['Find total moles of atoms in the two samples.',14,'Helium contributes 11 mol of atoms. One mole of CO₂ contributes three more.'],
  ['Find the mass of helium in g with as many particles as the CO₂ sample.',4,'One mole of helium atoms matches one mole of CO₂ molecules. Use the helium molar mass.']
]);
source('alloy', amounts, 'A 100 g alloy contains 60 g of metal A and the rest metal B. Atomic molar masses are A 30 and B 80 g/mol.', [
  ['Find the mass of B in g.',40,'Subtract the 60 g of A from the full 100 g.'],
  ['Find moles of A atoms.',2,'Divide 60 g by the A molar mass of 30 g/mol.'],
  ['Find moles of B atoms.',0.5,'Divide the remaining 40 g by 80 g/mol.'],
  ['What percentage of the atoms are A?',80,'Use mole counts rather than masses. Divide 2 by 2.5 and multiply by 100.'],
  ['Find mean mass in g per mole of alloy atoms.',40,'The sample has 2 + 0.5 mol of atoms. Divide 100 g by 2.5.']
]);
source('air', amounts, 'An ideal gas mixture contains 0.8 mol of N₂ and 0.2 mol of O₂ in 24 L at 100 kPa. Use molar masses 28 and 32 g/mol respectively.', [
  ['Find the oxygen mole fraction.',0.2,'Divide 0.2 mol by the total of 0.8 + 0.2 mol.'],
  ['Find the partial pressure of nitrogen in kPa.',80,'Multiply the total 100 kPa by the nitrogen mole fraction of 0.8.'],
  ['Find total gas mass in g.',28.8,'Add masses from both components, 0.8 × 28 + 0.2 × 32.'],
  ['Find the density in g/L.',1.2,'Divide total mass 28.8 g by volume 24 L.'],
  ['Find moles of atoms in the mixture.',2,'Both gases are diatomic. Double the total of one mole of molecules.']
]);

const solution = 'Solutions';
source('glucose', solution, 'A glucose solution contains 9 g of glucose in a final volume of 250 mL. Glucose molar mass is 180 g/mol. Assume the solution is uniform.', [
  ['Find the amount of glucose in mol.',0.05,'Divide 9 g by the molar mass of 180 g/mol.'],
  ['Find concentration in g/L.',36,'Convert 250 mL to 0.25 L. Divide 9 g by 0.25 L.'],
  ['Find concentration in mol/L.',0.2,'Divide 0.05 mol of glucose by the volume 0.25 L.'],
  ['Find glucose mass in a 50 mL portion in g.',1.8,'A 50 mL portion is one fifth of the full volume. Divide 9 g by five.'],
  ['What volume in mL contains 0.03 mol of glucose?',150,'Divide 0.03 mol by 0.2 mol/L, then convert litres to millilitres.']
]);
source('dilution', solution, 'A model dye solution has concentration 0.8 mol/L. A 25 mL portion is diluted to a final volume of 200 mL with no dye loss.', [
  ['Find the dilution factor, final volume divided by initial volume.',8,'Compare volumes in matching units, 200/25.'],
  ['Find the amount of dye in the diluted solution in mol.',0.02,'Dilution preserves moles. Multiply the initial 0.8 mol/L by 0.025 L.'],
  ['Find the final concentration in mol/L.',0.1,'Divide the starting concentration 0.8 by the dilution factor of eight.'],
  ['What percentage of the initial concentration remains?',12.5,'The final concentration is one eighth of the original. Multiply by 100.'],
  ['What final volume in mL would instead give 0.04 mol/L from the same portion?',500,'Divide 0.02 mol by 0.04 mol/L and convert 0.5 L to mL.']
]);
source('blend', solution, 'Two samples of the same salt solution have concentrations 0.3 mol/L and 0.6 mol/L. Their volumes are 200 mL and 100 mL respectively. After mixing, volumes add and no salt is lost.', [
  ['Find the amount of salt in the first sample in mmol.',60,'Multiplying 0.3 mol/L by 200 mL gives millimoles directly.'],
  ['What percentage of the total salt came from the second sample?',50,'Each sample supplies 60 mmol despite the different volumes. The second supplies half.'],
  ['Find the combined volume in L.',0.3,'Add 200 mL and 100 mL, then divide by 1000.'],
  ['Find the final concentration in mol/L.',0.4,'Divide the combined 0.12 mol by 0.3 L.'],
  ['How many mmol are in 75 mL of the mixture?',30,'The mixture contains 0.4 mmol per mL. Multiply by 75.']
]);
source('brine', solution, 'A salt solution has a mass of 250 g, a salt content of 8% by mass and a density of 1.25 g/mL. Only water and salt are present.', [
  ['Find the mass of salt in g.',20,'Multiply 250 g by the mass fraction 0.08.'],
  ['Find the water mass in g.',230,'Subtract the 20 g of salt from the total 250 g.'],
  ['Find the volume of solution in mL.',200,'Divide mass 250 g by density 1.25 g/mL.'],
  ['Find salt concentration in g/L.',100,'Divide 20 g of salt by the solution volume of 0.2 L.'],
  ['If the water mass decreases by 50 g with no salt loss, find the new salt percentage by mass.',10,'The mass of solution falls to 200 g. Divide 20 by 200 and multiply by 100.']
]);

const ratios = 'Reaction quantities';
source('model', ratios, 'In a particle model, 2 A + B → A₂B. Initially there are 14 A particles and 10 B particles. The reaction proceeds as far as possible.', [
  ['How many product particles form?',7,'Each product needs two A particles and one B. The smaller of 14/2 and 10 is seven.'],
  ['How many B particles remain?',3,'Seven product particles consume seven B. Subtract from ten.'],
  ['How many A particles remain?',0,'Seven reaction events use 2 × 7 A particles, exhausting the original fourteen.'],
  ['How many separate particles remain including the product?',10,'Count seven product particles plus three unreacted B particles.'],
  ['How many extra A particles would convert all remaining B?',6,'Three B remain and each needs two A particles. Multiply 3 by 2.']
]);
source('chalk', ratios, 'The equation CaCO₃ → CaO + CO₂ describes a complete conversion of 25 g of pure calcium carbonate. Molar masses in g/mol are 100, 56 and 44 respectively. At the stated conditions one mole of gas occupies 24 L.', [
  ['Find the starting amount of carbonate in mol.',0.25,'Divide 25 g by 100 g/mol.'],
  ['Find mass of calcium oxide in g.',14,'Each mole of carbonate yields one mole of oxide. Multiply 0.25 by 56.'],
  ['Find the mass of carbon dioxide in g.',11,'The gas amount equals 0.25 mol. Multiply by 44 g/mol.'],
  ['Find the volume of carbon dioxide in L.',6,'Multiply the gas amount, 0.25 mol, by 24 L/mol.'],
  ['What percentage of initial mass is in the solid product?',56,'Divide 14 g of oxide by the starting 25 g and multiply by 100.']
]);
source('yield', ratios, 'In a model reaction A + 2 B → C, the starting amounts are 0.4 mol A and 1.2 mol B. Product C has molar mass 90 g/mol. The isolated product weighs 27 g.', [
  ['Find the maximum amount of C in mol.',0.4,'Compare 0.4 mol of A with 1.2/2 mol allowed by B. The smaller limits production.'],
  ['How much B in mol remains if all A reacts by this equation?',0.4,'Two B are used per A. Subtract 2 × 0.4 mol from 1.2 mol.'],
  ['Find the theoretical mass of C in g.',36,'Multiply the maximum 0.4 mol by 90 g/mol.'],
  ['Find the isolated amount of C in mol.',0.3,'Divide the measured 27 g by the molar mass of 90 g/mol.'],
  ['Find the isolated yield as a percentage.',75,'Compare the isolated 27 g to the theoretical 36 g, then multiply by 100.']
]);
source('recovery', ratios, 'A 50 g mineral sample contains 80% of compound XY by mass. The rest is inert. Each mole of XY can give one mole of X. Molar masses are XY 100 and X 60 g/mol. Recovery is 90% of theoretical X.', [
  ['Find the mass of inert material in g.',10,'The remaining fraction is 1 − 0.8. Multiply by 50 g.'],
  ['Find the amount of XY in mol.',0.4,'The sample contains 40 g of XY. Divide by 100 g/mol.'],
  ['Find theoretical mass of X in g.',24,'One mole of X per XY gives 0.4 × 60 g.'],
  ['Find recovered mass of X in g.',21.6,'Multiply the theoretical 24 g by the fraction 0.9.'],
  ['What percentage of the original sample mass is recovered X?',43.2,'Divide the recovered 21.6 g by the original 50 g and multiply by 100.']
]);

const rates = 'Rates and equilibrium';
source('progress', rates, 'A graph gives product volume in mL at 0, 10, 20, 30 and 40 s as 0, 30, 48, 54 and 54 respectively. Conditions for measuring volume are constant.', [
  ['Find the mean rate in the first 10 s in mL/s.',3,'Divide the 30 mL increase by 10 s.'],
  ['Find the mean rate from 10 to 20 s in mL/s.',1.8,'Subtract the two volumes before dividing by time, (48 − 30)/10.'],
  ['Find mean rate over the entire 40 s in mL/s.',1.35,'Use the overall increase of 54 mL over the entire 40 seconds.'],
  ['Find the first recorded time in s at which the final volume is reached.',30,'The readings at 30 and 40 seconds are both 54 mL. Choose the earlier one.'],
  ['How many times as large is the first 10 s mean rate as the mean rate from 20 to 30 s?',5,'The equal time spans give volume gains of 30 mL and 6 mL. Divide 30 by 6.']
]);
source('decay', rates, 'The concentration of a dissolved model species halves every 12 minutes. Its initial concentration is 0.64 mol/L. Volume is fixed.', [
  ['Find concentration in mol/L after 24 minutes.',0.16,'Two successive halvings divide 0.64 by four.'],
  ['How many minutes until concentration reaches 0.08 mol/L?',36,'A factor of eight requires three half-lives of 12 minutes each.'],
  ['What percentage remains after 48 minutes?',6.25,'Four halvings leave 1/16 of the start. Multiply by 100.'],
  ['Find concentration in mol/L lost during the second half-life.',0.16,'The second interval goes from 0.32 to 0.16 mol/L. Subtract the latter.'],
  ['Find the mean disappearance rate over 24 minutes in mol/(L·min).',0.02,'Divide the concentration decrease 0.64 − 0.16 by 24.']
]);
source('equilibrium', rates, 'In a 2 L vessel, A + B ⇌ C starts with 4 mol A, 6 mol B and no C. At equilibrium there are 2 mol C. Use concentrations in mol/L.', [
  ['Find equilibrium amount of A in mol.',2,'Two moles of C require two moles of A. Subtract from four.'],
  ['Find equilibrium concentration of B in mol/L.',2,'Subtract 2 mol from 6 mol and divide by 2 L.'],
  ['Find equilibrium concentration of C in mol/L.',1,'The stated 2 mol of product occupy 2 L. Divide amount by volume.'],
  ['Evaluate the numerical concentration ratio [C]/([A][B]) at equilibrium.',0.5,'Use equilibrium concentrations 1, 2 and 1 mol/L for A, B and C. Compute 1/(1 × 2).'],
  ['What percentage of the starting A has been converted at equilibrium?',50,'Two of the original four moles have reacted overall. Convert the fraction to a percentage.']
]);
source('ratelaw', rates, 'A model has rate r = k[A]²[B]. At fixed temperature k = 2 L²/(mol²·s), [A] = 0.5 mol/L and [B] = 0.4 mol/L. Treat each proposed change independently.', [
  ['Find the initial rate in mol/(L·s).',0.2,'Substitute the starting values in 2 × 0.5² × 0.4.'],
  ['By what factor does the rate change if only [A] doubles?',4,'The exponent on A is two. Square the factor two.'],
  ['Find rate in mol/(L·s) if only [B] falls to 0.1 mol/L.',0.05,'The rate is proportional to B. Divide 0.2 by four.'],
  ['By what factor does the rate change when [A] doubles and [B] halves?',2,'Combine the factors 2² from A and 0.5 from B by multiplication.'],
  ['What is the overall order in the stated rate law?',3,'Sum the concentration exponents, two for A and one for B.']
]);

const energetics = 'Chemical energetics';
source('profile', energetics, 'An energy profile shows reactants at 70 kJ/mol, a single peak at 150 kJ/mol and products at 30 kJ/mol. A catalyst lowers the peak to 110 kJ/mol.', [
  ['Find the signed forward enthalpy change in kJ/mol.',-40,'Subtract reactant energy from product energy, 30 − 70.'],
  ['Find the uncatalysed forward activation energy in kJ/mol.',80,'Measure from the reactants to the peak, 150 − 70.'],
  ['Find the uncatalysed reverse activation energy in kJ/mol.',120,'The reverse path starts at 30 kJ/mol. Subtract it from 150.'],
  ['Find the catalysed forward activation energy in kJ/mol.',40,'The starting level stays at 70 while the new peak is 110. Subtract.'],
  ['Find the signed catalysed reverse enthalpy change in kJ/mol.',40,'The catalyst leaves the endpoints unchanged. The reverse change is 70 − 30.']
]);
source('calorimeter', energetics, 'In a calorimetry record, 100 g of solution warms from 21 °C to 26 °C as 0.05 mol of reactant is consumed. Use 4.2 J/(g·°C) and assume only the solution absorbs the released heat.', [
  ['Find temperature rise in °C.',5,'Subtract the starting temperature of 21 from the final 26.'],
  ['Find the heat capacity of the solution in J/°C.',420,'Multiply the 100 g mass by 4.2 J per gram per degree.'],
  ['Find heat absorbed by the solution in J.',2100,'Multiply heat capacity 420 J/°C by the 5 °C rise.'],
  ['Find the signed heat change for the reaction in kJ.',-2.1,'The reaction loses the 2100 J gained by the solution. Change sign and convert to kJ.'],
  ['Find the signed reaction heat per mole consumed in kJ/mol.',-42,'Divide the reaction heat of −2.1 kJ by the amount of 0.05 mol.']
]);
source('cycle', energetics, 'A model chemical cycle has changes A → B of +35 kJ/mol and B → C of −90 kJ/mol. The direct path A → C has the same net change. Quantities refer to one mole converted.', [
  ['Find the signed change for A → C in kJ/mol.',-55,'Add both steps with signs, 35 − 90.'],
  ['Find the signed change for C → B in kJ/mol.',90,'Reversing the B → C step reverses the sign of −90.'],
  ['Find signed heat in kJ for 2 mol undergoing C → A.',110,'Reverse the forward change of −55 kJ/mol and multiply by two.'],
  ['Find the signed heat in kJ for 0.4 mol undergoing A → B.',14,'Scale the +35 kJ/mol change by 0.4 mol.'],
  ['Find net change in kJ/mol for the closed route A → B → C → A.',0,'Returning to the same state cancels the changes, 35 − 90 + 55.']
]);
source('phase', energetics, 'For a model substance at its melting and boiling points respectively, molar enthalpies of fusion and vaporisation are +6 and +40 kJ/mol. Molar mass is 20 g/mol. Consider each phase change separately.', [
  ['Find energy in kJ absorbed in melting 30 g.',9,'Divide 30 g by 20 g/mol then multiply 1.5 mol by 6 kJ/mol.'],
  ['Find the signed enthalpy change in kJ for freezing 2 mol.',-12,'Freezing reverses fusion. Multiply −6 by 2.'],
  ['How many mol vaporise on absorbing 100 kJ at the boiling point?',2.5,'Divide the supplied 100 kJ by 40 kJ/mol.'],
  ['Find the signed enthalpy change in kJ for condensing 10 g.',-20,'Half a mole condenses. Reverse the vaporisation sign and halve 40.'],
  ['Find the energy per gram for vaporisation in J/g.',2000,'Convert 40 kJ to 40,000 J, then divide by 20 g per mole.']
]);

const analysis = 'Chemical data analysis';
source('indicator', analysis, 'At 25 °C use pH = −log₁₀[H⁺] with concentrations in mol/L and pH + pOH = 14. Sample A has [H⁺] = 10⁻⁴ mol/L and sample B has pH 6.', [
  ['Find the pH of A.',4,'The base-ten logarithm of 10⁻⁴ is −4. Reverse its sign.'],
  ['Find the pOH of A.',10,'Subtract pH 4 from 14.'],
  ['Find the ratio of hydrogen ion concentration in A to that in B.',100,'Divide 10⁻⁴ by 10⁻⁶. The two-unit pH difference corresponds to a factor of 100.'],
  ['Find the hydrogen ion concentration of B in μmol/L.',1,'A pH of 6 implies 10⁻⁶ mol/L. Multiply by one million to convert to μmol/L.'],
  ['If hydrogen ion concentration in A becomes ten times smaller, find its new pH.',5,'Dividing 10⁻⁴ by ten gives 10⁻⁵. Take the negative base-ten logarithm.']
]);
source('absorbance', analysis, 'A calibration line relates absorbance A and concentration c in mg/L by A = 0.04c + 0.02, valid from 0 to 20 mg/L. An unknown reads 0.50.', [
  ['Find the blank absorbance at zero concentration.',0.02,'At c = 0 only the intercept remains.'],
  ['Find the blank-corrected reading of the unknown.',0.48,'Remove the baseline from the measurement, 0.50 − 0.02.'],
  ['Find the unknown concentration in mg/L.',12,'Divide the corrected signal 0.48 by the slope 0.04.'],
  ['Predict absorbance at half the unknown concentration.',0.26,'Halve 12 mg/L then restore the blank in 0.04 × 6 + 0.02.'],
  ['Find the largest absorbance within the calibration range.',0.82,'The positive slope puts the maximum at 20 mg/L. Use 0.04 × 20 + 0.02.']
]);
source('chromatogram', analysis, 'A paper chromatogram has its baseline at the 1 cm mark and the solvent front at 9 cm. Spots A and B end at 3 cm and 7 cm. The retention factor is spot travel divided by solvent travel.', [
  ['Find solvent travel in cm.',8,'Measure from the baseline, so subtract 1 cm from 9 cm.'],
  ['Find the retention factor of A.',0.25,'Spot A moves 3 − 1 cm. Divide that distance by 8 cm.'],
  ['Find the retention factor of B.',0.75,'Spot B travels 6 cm while the solvent travels 8 cm. Divide 6 by 8.'],
  ['Find separation of the two spot centres in cm.',4,'Subtract their final positions, 7 − 3. The baseline cancels.'],
  ['With unchanged retention factors and 12 cm solvent travel, how far in cm would B move from the baseline?',9,'Multiply the B retention factor of 0.75 by the new travel of 12 cm.']
]);
source('replicates', analysis, 'Three measurements of salt concentration are 9.6, 9.8 and 10.0 mg/L. The reference value is 10.0 mg/L.', [
  ['Find the mean concentration in mg/L.',9.8,'Sum the three results and divide by three.'],
  ['Find the range in mg/L.',0.4,'Subtract the minimum of 9.6 from the maximum of 10.0.'],
  ['Find signed mean error in mg/L as mean minus reference.',-0.2,'Subtract 10.0 from the mean of 9.8.'],
  ['Find the absolute percentage error of the mean relative to the reference.',2,'Divide the 0.2 mg/L error magnitude by 10.0 and multiply by 100.'],
  ['What fourth reading in mg/L would make the four-reading mean 10.0 mg/L?',10.6,'A target total of 40 mg/L minus the current sum of 29.4 gives the fourth result.']
]);
