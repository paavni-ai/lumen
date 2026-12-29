const { items, source } = require('./numerical')();
module.exports = items;

const motion = 'Motion';
source('path', motion, 'A walker goes 120 m east in 60 s, rests for 20 s, then goes 60 m west in 40 s. Take east as positive.', [
  ['Find the total distance in m.',180,'Both legs add to the distance travelled, so use 120 + 60.'],
  ['Find the signed displacement in m.',60,'The westward leg cancels part of the first leg. Use 120 − 60.'],
  ['Find the average speed in m/s including the rest.',1.5,'Divide the path length, 180 m, by all 120 seconds.'],
  ['Find the average velocity in m/s over the entire trip.',0.5,'Use displacement over elapsed time, (120 − 60)/120.'],
  ['Find the mean velocity of the return leg in m/s.',-1.5,'The return displacement is negative, so divide −60 by 40.']
]);
source('tram', motion, 'A tram accelerates uniformly from 4 m/s to 16 m/s in 6 s, then holds 16 m/s for 10 s.', [
  ['Find the initial acceleration in m/s².',2,'Divide the velocity change of 12 m/s by 6 seconds.'],
  ['How far does the tram move in the first 6 s, in m?',60,'Under uniform acceleration the mean speed is (4 + 16)/2. Multiply by 6.'],
  ['Find the speed 4 s after the start, in m/s.',12,'Each second adds 2 m/s to the initial 4 m/s. Use 4 + 2 × 4.'],
  ['Find the total distance in m over both stages.',220,'Add the trapezium and rectangle under the velocity graph, 60 + 16 × 10.'],
  ['Find the mean speed for the entire 16 s in m/s.',13.75,'Divide the total distance, 60 + 160 m, by 16 seconds.']
]);
source('ball', motion, 'A ball leaves the ground vertically at 20 m/s. Take upward as positive, neglect air resistance and use g = 10 m/s².', [
  ['Find its velocity after 3 s in m/s.',-10,'Gravity subtracts 10 m/s each second. Evaluate 20 − 10 × 3.'],
  ['How many seconds until the highest point?',2,'Velocity vanishes when 20 − 10t = 0. Solve for t.'],
  ['What is the maximum height in m?',20,'The ascent takes 2 s at a mean speed of (20 + 0)/2 m/s.'],
  ['Find its height in m after 3 s.',15,'Use initial speed times time minus the gravitational term, 20 × 3 − 5 × 3².'],
  ['Find the average speed in m/s over the flight back to the ground.',10,'The ball covers 20 m up and 20 m down in 4 s. Divide distance by time.']
]);
source('turn', motion, 'A toy train travels at constant speed around a circular track of radius 3 m. One lap takes 6 s. Use π = 3.14.', [
  ['Find the path length of two laps in m.',37.68,'Two circumferences give 2 × (2 × 3.14 × 3).'],
  ['Find the speed in m/s.',3.14,'Divide the circumference 2πr by the period of 6 s.'],
  ['Find the magnitude of displacement after half a lap in m.',6,'Opposite points on the circle are one diameter apart. Double the radius.'],
  ['Find the lap frequency in Hz.',1/6,'Frequency counts cycles per second. Take the reciprocal of the 6 s period.'],
  ['Find the centripetal acceleration in m/s².',3.14**2/3,'Divide the square of the speed, 3.14 m/s, by the radius 3 m.']
]);

const forces = 'Forces and momentum';
source('cart', forces, 'A 6 kg cart starts from rest. A constant 24 N horizontal pull acts against 6 N of friction for 4 s on level ground.', [
  ['Find the net horizontal force in N.',18,'Friction opposes the pull, leaving 24 − 6 N.'],
  ['Find the acceleration in m/s².',3,'Apply Newton’s second law to the net force. Divide 18 N by 6 kg.'],
  ['Find the final speed in m/s.',12,'Multiply the acceleration of 3 m/s² by 4 s from rest.'],
  ['Find the net impulse in N·s.',72,'Multiply the resultant force of 18 N by its duration of 4 s.'],
  ['How far does the cart travel in m?',24,'The mean speed is half the final speed of 12 m/s. Multiply by 4 s.']
]);
source('lift', forces, 'A 50 kg passenger stands on a scale in a lift. Use g = 10 m/s² and take upward as positive.', [
  ['What force in N does the scale show at constant upward speed?',500,'Zero acceleration means the normal force balances 50 × 10 N of weight.'],
  ['What force in N does the scale show at acceleration +2 m/s²?',600,'The upward force must exceed weight by ma. Evaluate 50 × (10 + 2).'],
  ['What force in N does the scale show while moving up and slowing at 3 m/s²?',350,'Acceleration points down. Use 50 × (10 − 3).'],
  ['Find acceleration in m/s² when the scale shows 450 N.',-1,'Divide the signed resultant 450 − 500 N by 50 kg.'],
  ['What is the net force in N when the scale shows 575 N?',75,'Subtract the downward weight of 500 N from the support force.']
]);
source('coupling', forces, 'A 2 kg glider travelling at +6 m/s sticks to a 4 kg glider travelling at −1.5 m/s. External impulse is negligible.', [
  ['Find the initial total momentum in kg·m/s.',6,'Add signed momenta, 2 × 6 + 4 × (−1.5).'],
  ['Find the common velocity in m/s.',1,'Conserved momentum is 6 kg·m/s. Divide by the combined mass of 6 kg.'],
  ['Find the impulse on the first glider in N·s.',-10,'Its speed changes from +6 to +1 m/s. Use 2 × (1 − 6).'],
  ['Find initial total kinetic energy in J.',40.5,'Kinetic energies add regardless of direction. Sum 2 × 6²/2 and 4 × 1.5²/2.'],
  ['How much kinetic energy is lost in J?',37.5,'The final energy is 6 × 1²/2 J. Subtract it from 40.5 J.']
]);
source('beam', forces, 'A light horizontal beam pivots at its centre. A 30 N load hangs 2 m to the left. A second load hangs 1.5 m to the right. Ignore beam weight.', [
  ['Find the moment magnitude of the left load in N·m.',60,'Multiply the force by its perpendicular arm, 30 × 2.'],
  ['What right load in N balances the beam?',40,'Equal moments require a right load of 60/1.5 N.'],
  ['Find the upward pivot force in N when balanced.',70,'The pivot supports both downward loads, 30 + 40 N.'],
  ['If the right load is 20 N, find the net moment in N·m with anticlockwise positive.',30,'Subtract the clockwise moment 20 × 1.5 from the left moment of 60.'],
  ['Where in m from the pivot should a 50 N right load hang to balance?',1.2,'Divide the required moment, 60 N·m, by the new force of 50 N.']
]);

const energy = 'Energy and power';
source('ramp', energy, 'A 5 kg parcel starts at rest and descends a ramp through a vertical drop of 4 m. Friction transfers 40 J to thermal energy. Use g = 10 m/s².', [
  ['Find the gravitational energy decrease in J.',200,'Use mass times gravity times height, 5 × 10 × 4.'],
  ['Find the kinetic energy at the bottom in J.',160,'Subtract 40 J of thermal transfer from 200 J of released potential energy.'],
  ['Find the speed at the bottom in m/s.',8,'Set mv²/2 equal to 160 J. Take the positive square root of 320/5.'],
  ['What percentage of the released energy becomes kinetic energy?',80,'Divide 160 J by 200 J and multiply by 100.'],
  ['If the ramp is 8 m long, find the mean resisting force in N.',5,'Divide energy transferred by distance along the ramp, 40/8.']
]);
source('spring', energy, 'An ideal spring has stiffness 200 N/m. It is compressed by 0.15 m and released to launch a 0.5 kg trolley from rest on a frictionless track.', [
  ['Find the initial spring force magnitude in N.',30,'Hooke’s law gives stiffness times compression, 200 × 0.15.'],
  ['Find the stored energy in J.',2.25,'The area under the linear force graph is 200 × 0.15²/2.'],
  ['Find the trolley’s maximum speed in m/s.',3,'Equate kinetic energy to 2.25 J and take the square root of 4.5/0.5.'],
  ['Find the initial acceleration magnitude in m/s².',60,'Divide the initial spring force of 30 N by the mass of 0.5 kg.'],
  ['What percentage of the initial elastic energy remains at half compression?',25,'Elastic energy scales with displacement squared. Square one half and convert to percent.']
]);
source('motor', energy, 'A motor draws a steady 500 W and lifts a 40 kg load vertically by 6 m in 8 s at constant speed. Use g = 10 m/s².', [
  ['Find the electrical energy supplied in J.',4000,'Multiply input power by run time, 500 × 8.'],
  ['Find the useful work in J.',2400,'The gain in gravitational energy is 40 × 10 × 6.'],
  ['Find the useful output power in W.',300,'Divide the 2400 J of useful work by 8 s.'],
  ['Find efficiency as a percentage.',60,'Compare useful and supplied power, 300/500 × 100.'],
  ['Find the energy dissipated in J.',1600,'Subtract useful energy from input energy, 4000 − 2400.']
]);
source('pedal', energy, 'A cyclist maintains 8 m/s for 75 s on a level road. Total resistance is 25 N. Energy delivered at the wheel is 80% of pedal input.', [
  ['How far does the cyclist travel in m?',600,'At constant speed, distance is 8 × 75.'],
  ['Find the propulsive force at the wheel in N.',25,'At steady velocity the net force is zero, so propulsion balances resistance.'],
  ['Find the power delivered at the wheel in W.',200,'Power for a force along the motion is 25 × 8.'],
  ['Find the average pedal input power in W.',250,'Divide 200 W of wheel power by the efficiency fraction 0.8.'],
  ['Find the energy lost between pedals and wheel in J.',3750,'The difference in power is 250 − 200 W. Multiply by 75 s.']
]);

const waves = 'Waves';
source('rope', waves, 'A travelling wave on a rope has amplitude 4 cm and wavelength 0.6 m. A point completes 15 oscillations in 3 s.', [
  ['Find the frequency in Hz.',5,'Divide the number of complete cycles by elapsed seconds, 15/3.'],
  ['Find the period in s.',0.2,'Divide the 3 s interval by 15 cycles.'],
  ['Find the wave speed in m/s.',3,'Each cycle advances 0.6 m. Multiply by 5 cycles per second.'],
  ['Find the vertical distance between crest and trough in cm.',8,'The crest and trough lie one amplitude either side of equilibrium. Double 4 cm.'],
  ['How many wavelengths fit along 9 m of rope?',15,'Divide the rope length by one wavelength, 9/0.6.']
]);
source('echo', waves, 'A short sound pulse travels to a cliff and back to its source in 0.8 s. Sound speed is 340 m/s and frequency is 680 Hz.', [
  ['Find the total path length in m.',272,'Multiply speed by round-trip time, 340 × 0.8.'],
  ['Find the distance to the cliff in m.',136,'The 272 m path includes the return journey. Halve it.'],
  ['Find the sound wavelength in m.',0.5,'Divide the propagation speed by frequency, 340/680.'],
  ['Find the one-way travel time in milliseconds.',400,'Halve 0.8 s and multiply by 1000 to convert to milliseconds.'],
  ['If the source moves 34 m nearer before a new pulse, find its return time in s.',0.6,'The new round trip covers 2 × (136 − 34) m. Divide by 340 m/s.']
]);
source('string', waves, 'A string fixed at both ends is 1.2 m long. Waves travel along it at 120 m/s. Assume ideal standing waves.', [
  ['Find the fundamental wavelength in m.',2.4,'Half a wavelength fits between fixed ends in the lowest mode. Double 1.2 m.'],
  ['Find the fundamental frequency in Hz.',50,'Divide 120 m/s by twice the string length, 2.4 m.'],
  ['Find the third harmonic frequency in Hz.',150,'The third mode has three times the fundamental frequency of 50 Hz.'],
  ['How many nodes, including both ends, are in the fourth harmonic?',5,'Four loops have three interior boundaries and two fixed ends.'],
  ['Find the separation of adjacent nodes in the third harmonic in m.',0.4,'Three equal half-waves span 1.2 m. Divide by three.']
]);
source('glass', waves, 'Light of vacuum wavelength 600 nm enters glass with refractive index 1.5 from air of index 1. Use c = 300 million m/s.', [
  ['Find the speed in glass in millions of m/s.',200,'The index is the ratio of vacuum speed to material speed. Divide 300 by 1.5.'],
  ['Find the wavelength in glass in nm.',400,'Frequency is unchanged, so wavelength is reduced by the index factor. Use 600/1.5.'],
  ['Find the frequency in terahertz, where 1 THz = 10¹² Hz.',500,'Divide 3 × 10⁸ by 600 × 10⁻⁹ and convert Hz to THz.'],
  ['If the incident angle has sine 0.6, find the sine of the refracted angle.',0.4,'Snell’s law gives 1 × 0.6 divided by 1.5.'],
  ['Find travel time through 1 m of glass along the ray in nanoseconds.',5,'Divide 1 m by 2 × 10⁸ m/s and multiply by 10⁹ ns per second.']
]);

const circuits = 'Electric circuits';
source('series', circuits, 'Ideal resistors of 4 Ω and 8 Ω are in series across 18 V.', [
  ['Find the equivalent resistance in Ω.',12,'The same current crosses both resistors. Add 4 and 8.'],
  ['Find the circuit current in A.',1.5,'Apply Ohm’s law to the complete circuit, 18/12.'],
  ['Find the voltage across the 8 Ω resistor in V.',12,'Multiply the series current of 1.5 A by 8 Ω.'],
  ['Find the power in the 4 Ω resistor in W.',9,'Use current squared times resistance, 1.5² × 4.'],
  ['Find the charge passing the supply in 20 s in C.',30,'Multiply 1.5 A of current by 20 s.']
]);
source('parallel', circuits, 'A 6 Ω resistor and a 3 Ω resistor are connected in parallel across an ideal 12 V supply.', [
  ['Find current through the 6 Ω branch in A.',2,'Each branch receives 12 V. Divide 12 by 6.'],
  ['Find the total supply current in A.',6,'Add branch currents, 12/6 + 12/3.'],
  ['Find the equivalent resistance in Ω.',2,'Divide 12 V by the combined current of 6 A.'],
  ['Find the combined power in W.',72,'Multiply supply voltage 12 V by total current 6 A.'],
  ['If the 6 Ω branch is disconnected, find the remaining power in W.',48,'The 3 Ω branch still has 12 V across it. Evaluate 12²/3.']
]);
source('charge', circuits, 'A lamp transfers 180 C through its filament in 2 minutes at a steady voltage of 6 V and constant current.', [
  ['Find the current in A.',1.5,'Convert two minutes to 120 s. Divide 180 C by 120 s.'],
  ['Find the resistance in Ω.',4,'Divide 6 V by the current of 1.5 A.'],
  ['Find the electrical energy transferred in J.',1080,'Each coulomb transfers 6 J. Multiply 180 by 6.'],
  ['Find the power in W.',9,'Multiply voltage 6 V by current 1.5 A.'],
  ['How many seconds at this current would transfer 450 C?',300,'Divide the new charge by the unchanged current of 1.5 A.']
]);
source('capacitor', circuits, 'An ideal 20 μF capacitor is charged to 10 V and disconnected. Use 1 μF = 10⁻⁶ F.', [
  ['Find the charge magnitude on one plate in μC.',200,'Charge equals capacitance times voltage. Use 20 × 10 in micro-units.'],
  ['Find the energy stored in millijoules.',1,'Use CV²/2. The value 20 × 10²/2 in microjoules converts to mJ by dividing by 1000.'],
  ['Find the voltage in V if the plate charge magnitude falls to 60 μC.',3,'Divide 60 μC by 20 μF at constant capacitance.'],
  ['What percentage of the original energy remains at 5 V?',25,'Energy is proportional to voltage squared. Compute (5/10)² × 100.'],
  ['Find the average discharge current magnitude in mA if all charge leaves one plate in 0.04 s.',5,'Divide 200 μC by 0.04 s, then divide microamps by 1000.']
]);

const thermal = 'Thermal physics';
source('warming', thermal, 'A 210 W heater warms 0.5 kg of water from 20 °C to 50 °C. Use specific heat capacity 4200 J/(kg·°C). Ignore losses unless specified.', [
  ['Find the heat capacity of this water sample in J/°C.',2100,'Multiply the specific heat capacity by 0.5 kg.'],
  ['Find the energy needed in kJ.',63,'Use 0.5 × 4200 × (50 − 20) J and divide by 1000.'],
  ['Find the heating time in s.',300,'Divide 63,000 J of heat by 210 J per second.'],
  ['If only 75% of the power reaches the water, find the time in s.',400,'Divide the ideal time 300 s by 0.75.'],
  ['Starting from 20 °C, find the temperature in °C after 2 minutes.',32,'Divide 210 × 120 J by 2100 J/°C, then add the initial 20 °C.']
]);
source('melting', thermal, 'A heater delivers 500 J/s to 0.3 kg of ice at 0 °C. At this pressure it melts at 0 °C. Use latent heat 330 kJ/kg and water heat capacity 4200 J/(kg·°C). Ignore losses.', [
  ['Find the energy in kJ to melt all the ice.',99,'Multiply 330 kJ/kg by 0.3 kg. No warming occurs during melting.'],
  ['Find the time to melt all the ice in s.',198,'Convert 99 kJ to 99,000 J and divide by 500 J/s.'],
  ['How much ice in kg melts in the first 66 s?',0.1,'Divide the supplied 33 kJ by 330 kJ/kg.'],
  ['How much ice in kg remains after 132 s?',0.1,'A supply of 66 kJ melts 0.2 kg. Subtract from the initial 0.3 kg.'],
  ['How much extra energy in kJ warms the melted water from 0 °C to 10 °C?',12.6,'Use 0.3 × 4200 × 10 J and convert to kJ.']
]);
source('mixture', thermal, 'In an insulated cup, 0.2 kg of water at 80 °C mixes with 0.3 kg of water at 20 °C. Ignore the cup’s heat capacity. Use 4200 J/(kg·°C).', [
  ['Find the equilibrium temperature in °C.',44,'Take the mass-weighted mean, (0.2 × 80 + 0.3 × 20)/0.5.'],
  ['Find the temperature drop of the hot water in °C.',36,'Subtract the common final temperature of 44 °C from 80 °C.'],
  ['Find the energy gained by the cooler water in J.',30240,'Use its temperature rise of 44 − 20 °C in 0.3 × 4200 × 24.'],
  ['Find the total heat capacity after mixing in J/°C.',2100,'Both portions have the same specific heat. Multiply 0.5 kg by 4200.'],
  ['How much energy in kJ would warm the mixture to 54 °C?',21,'Multiply 2100 J/°C by the required 10 °C rise and convert to kJ.']
]);
source('gas', thermal, 'A fixed amount of ideal gas starts at 100 kPa, 3 L and 300 K. Each change below starts from this initial state.', [
  ['Find pressure in kPa after isothermal compression to 2 L.',150,'At fixed temperature pV is constant. Divide 100 × 3 by 2.'],
  ['Find the volume in L after heating to 450 K at constant pressure.',4.5,'Volume follows absolute temperature. Scale 3 L by 450/300.'],
  ['Find temperature in K if pressure falls to 80 kPa at constant volume.',240,'Scale 300 K by the pressure ratio 80/100.'],
  ['If both temperature and volume double, find the pressure in kPa.',100,'Pressure is proportional to T/V. The factors of two cancel.'],
  ['Find work done by the gas in J during expansion to 5 L at constant pressure. Use 1 kPa·L = 1 J.',200,'Multiply pressure by the volume increase, 100 × (5 − 3).']
]);

const fields = 'Fields and induction';
source('orbit', fields, 'At a planet’s surface gravitational field strength is 12 N/kg. Assume a spherical planet and an inverse-square field outside it. A probe has mass 25 kg.', [
  ['Find the probe’s surface weight in N.',300,'Multiply mass by local field strength, 25 × 12.'],
  ['Find the field strength in N/kg at two planet radii from the centre.',3,'Doubling centre distance divides the surface field by 2².'],
  ['Find the weight in N at an altitude equal to the planet’s radius.',75,'Centre distance doubles. Divide the surface weight of 300 N by four.'],
  ['At three planet radii from the centre, find the free-fall acceleration in m/s².',12/9,'The local acceleration equals the field strength, 12 divided by 3².'],
  ['At what centre distance, measured in planet radii, is the field 0.75 N/kg?',4,'Take the square root of 12/0.75 to undo the inverse-square relation.']
]);
source('plates', fields, 'Parallel plates 0.04 m apart have a potential difference of 120 V. Assume a uniform field. A positive charge of 2 μC starts from rest at the positive plate. Ignore gravity.', [
  ['Find the field magnitude in V/m.',3000,'Divide the potential difference by separation, 120/0.04.'],
  ['Find the electric force magnitude in mN.',6,'Multiply 2 × 10⁻⁶ C by 3000 N/C. Convert newtons to millinewtons.'],
  ['Find the potential drop in V after moving 0.01 m directly towards the other plate.',30,'A quarter of the plate spacing gives one quarter of 120 V.'],
  ['Find the kinetic energy gained across the gap in μJ.',240,'The work equals charge times potential drop, 2 μC × 120 V.'],
  ['If the gap doubles at fixed voltage, find the new field magnitude in V/m.',1500,'Use the same 120 V across 0.08 m. The field halves.']
]);
source('coil', fields, 'A coil of 50 turns encloses area 0.02 m² per turn. A uniform field normal to its plane falls linearly from 0.6 T to 0.2 T in 0.1 s. Circuit resistance is 8 Ω. Ignore self-inductance.', [
  ['Find initial flux through one turn in Wb.',0.012,'For a normal field multiply 0.6 T by the area of 0.02 m².'],
  ['Find the magnitude of the change in flux linkage in Wb·turn.',0.4,'Multiply 50 turns by 0.02 m² and the field change of 0.4 T.'],
  ['Find the induced voltage magnitude in V.',4,'Divide the flux linkage change of 0.4 by the elapsed 0.1 s.'],
  ['Find the induced current magnitude in A.',0.5,'The induced voltage is 4 V. Divide by resistance of 8 Ω.'],
  ['Find the charge magnitude flowing in the interval in C.',0.05,'The field changes steadily, giving 0.5 A for 0.1 s. Multiply these values.']
]);
source('transformer', fields, 'An ideal transformer has 600 primary turns and 150 secondary turns. Its primary receives 24 V AC and draws 0.5 A. Use RMS values and a resistive load.', [
  ['Find the ratio of primary turns to secondary turns.',4,'Divide 600 primary turns by 150 secondary turns.'],
  ['Find secondary voltage in V.',6,'Voltage follows the turns ratio. Multiply 24 by 150/600.'],
  ['Find output power in W.',12,'Ideal output equals input power, 24 × 0.5.'],
  ['Find secondary current in A.',2,'Divide the conserved power of 12 W by the secondary voltage of 6 V.'],
  ['Find secondary load resistance in Ω.',3,'Divide secondary voltage 6 V by secondary current 2 A.']
]);

const measure = 'Measurement and modelling';
source('block', measure, 'A uniform cuboid measures 2 cm by 3 cm by 5 cm and has mass 81 g. Use g = 10 m/s².', [
  ['Find its volume in cm³.',30,'Multiply all three side lengths, 2 × 3 × 5.'],
  ['Find density in g/cm³.',2.7,'Divide the mass, 81 g, by the volume of 30 cm³.'],
  ['Find density in kg/m³.',2700,'Each g/cm³ is 1000 kg/m³, so multiply 2.7 by 1000.'],
  ['Find the weight in N.',0.81,'Convert 81 g to 0.081 kg, then multiply by g.'],
  ['Find the least pressure it can exert resting flat on a face in Pa.',540,'Use the largest face of 15 cm² or 0.0015 m². Divide 0.81 N by that area.']
]);
source('pendulum', measure, 'Twenty full swings of a pendulum take 39.8 s, 40.2 s and 40.0 s in three trials. Estimate uncertainty using half the range.', [
  ['Find the mean time for twenty swings in s.',40,'Add all three times and divide by the trial count of three.'],
  ['Estimate the period of one swing in s.',2,'Divide the mean time of 40 s by 20 full cycles.'],
  ['Find the absolute uncertainty of the twenty-swing time in s.',0.2,'Halve the difference between 40.2 and 39.8 s.'],
  ['Find the absolute uncertainty of the period in s.',0.01,'Divide the total timing uncertainty of 0.2 s by 20.'],
  ['Find the percentage uncertainty in the period.',0.5,'The fractional uncertainty is unchanged by division by 20. Use 100 × 0.2/40.']
]);
source('sensor', measure, 'A force sensor has a linear response. At 0 N it reads 0.2 V and at 10 N it reads 2.2 V.', [
  ['Find the calibration gradient in V/N.',0.2,'Divide the voltage change of 2 V by the force change of 10 N.'],
  ['Find the reading at 6 N in V.',1.4,'Multiply 6 N by the slope 0.2 V/N and add the 0.2 V offset.'],
  ['What force in N produces 1.8 V?',8,'Remove the 0.2 V offset, then divide 1.6 V by 0.2 V/N.'],
  ['How much does the reading change in V when force rises from 3 N to 8 N?',1,'The offset cancels. Multiply the 5 N change by 0.2 V/N.'],
  ['Ignoring the offset, by how many N would a reading overestimate the actual force if the correct gradient is used?',1,'The spurious 0.2 V corresponds to 0.2/0.2 N of force.']
]);
source('cooling', measure, 'A warm object starts at 84 °C in a room held at 20 °C. Its temperature excess above room temperature halves every 5 minutes.', [
  ['Find the initial excess in °C.',64,'Subtract the room temperature of 20 °C from the initial 84 °C.'],
  ['Find the temperature in °C after 5 minutes.',52,'Halve the excess of 64 °C and add back 20 °C.'],
  ['Find the temperature in °C after 15 minutes.',28,'Three halvings leave an excess of 64/8 °C. Add the room temperature.'],
  ['How many minutes until it reaches 24 °C?',20,'The excess falls from 64 to 4 °C in four halvings. Multiply four by five minutes.'],
  ['Find the signed average temperature change per minute over the first 10 minutes in °C/min.',-4.8,'After two halvings the temperature is 36 °C. Divide 36 − 84 by 10.']
]);
