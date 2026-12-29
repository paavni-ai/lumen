// Each row is one mathematical family. Keep the four cases in stable order for attempt history.
const items = [];
function family(key, topic, cases, make, extension) {
  // Some fourth cases use a different representation or an inverse problem.
  if (extension) cases.push(extension);
  for (const [i, input] of cases.entries()) {
    const [stem, answer, explanation] = input === extension ? input : make(...input);
    items.push({ key: key + '-' + i, group: key, topic, stem, answer: String(answer),
      explanation, marks: 1, type: 'numeric', options: { tol: 0.000001 } });
  }
}

family('slope', 'Tangent lines', [[2,3,1],[3,5,2],[4,1,-2]], (a,b,x) => [
  `Find the slope of the tangent to y = ${a}x² + ${b}x at x = ${x}.`, 2*a*x+b,
  `Differentiate first. The slope is 2 × ${a} × (${x}) + ${b}.`], [
  `A tangent to a curve passes through (−1, 3) and (2, −21). What is the derivative of the curve at the point of contact?`, -8,
  `The tangent has gradient (−21 − 3) ÷ (2 − (−1)) = −24 ÷ 3. This equals the derivative at contact.`]);
family('vertex', 'Stationary points', [[1,8],[2,12],[3,6]], (a,b) => [
  `At which x does ${a === 1 ? "" : a}x² − ${b}x + 7 reach its minimum?`, b/(2*a),
  `The derivative is ${2*a}x − ${b}. Set it to zero. The positive second derivative confirms a minimum.`], [
  `A differentiable function has derivative (2x − 5)(x + 1). At which x does it have a local minimum?`, 2.5,
  `The derivative vanishes at −1 and 2.5. Its sign changes from negative to positive only at 2.5.`]);
family('rate', 'Average rate of change', [[2,1,3],[3,0,4],[4,2,5]], (a,l,r) => [
  `A tank contains ${a}t² + 30 litres at minute t. Find the average rate of change in L/min from minute ${l} to ${r}.`, a*(r+l),
  `Divide ${a} × (${r}² − ${l}²) by ${r-l}. The constant volume cancels.`], [
  `A train is 18 km from its starting point at 09:20 and 48 km away at 10:00. Find the average rate of change of this distance in km/h.`, 45,
  `The change is 30 km over 40 minutes, or two thirds of an hour. Divide 30 by 2/3.`]);
family('chain', 'Chain rule', [[2,1,2],[3,2,1],[4,3,0]], (a,b,x) => [
  `For f(x) = (${a}x + ${b})³, evaluate f′(${x}).`, 3*a*(a*x+b)**2,
  `The inner derivative is ${a}. Multiply it by 3 times the square of the inner value, ${a*x+b}.`], [
  `Let h(x) = f(g(x)). Given g(1) = 6, g′(1) = 5 and f′(6) = 108, find h′(1).`, 540,
  `Multiply the outer derivative evaluated at g(1) by the inner derivative at 1, giving 108 × 5.`]);
family('product', 'Product rule', [[2,3],[4,1],[3,2]], (a,x) => [
  `For g(x) = x²(x + ${a}), find g′(${x}).`, 3*x*x+2*a*x,
  `The product rule gives 2x(x + ${a}) + x². Substitute x = ${x} into both terms.`], [
  `Let h(x) = u(x)v(x). At x = 2, u = 3, v = 5, u′ = 1 and v′ = −4. Find h′(2).`, -7,
  `Apply the product rule u′v + uv′ to get 1 × 5 + 3 × (−4).`]);
family('integral', 'Signed area', [[2,5,3],[4,2,2],[6,7,1]], (a,b,x) => [
  `Evaluate the definite integral of ${a}x − ${b} from x = 0 to x = ${x}. Keep its sign.`, a*x*x/2-b*x,
  `Use the antiderivative ${a/2}x² − ${b}x at the upper limit and subtract its value at zero.`], [
  `Between x = 0 and x = 6 a curve encloses 28 square units above the x-axis and 8 below. Find its signed integral over that interval.`, 20,
  `Areas below the axis contribute negatively. Subtract 8 from 28.`]);
family('constant', 'Antiderivatives', [[4,2,11],[6,3,12],[8,1,15],[2,-3,5]], (a,x,y) => [
  `A function has derivative ${a}x and f(${x}) = ${y}. Find f(0).`, y-a*x*x/2,
  `Write f(x) = ${a/2}x² + C. The constant C is ${y} − ${a/2} × (${x})².`]);
family('rectangle', 'Optimisation', [[18],[26],[36]], p => [
  `A rectangle has perimeter ${p} m. Find the greatest possible area in square metres.`, (p/4)**2,
  `The area x(${p/2} − x) is largest when the sides are equal. Square the side length ${p/4}.`], [
  `A gardener has 44 m of fencing for all four sides of a rectangular plot. Its width must be at least 9 m. What is the maximum possible area in m²?`, 121,
  `For width w, area is w(22 − w) = 121 − (w − 11)². The width 11 m satisfies the constraint.`]);
family('log', 'Logarithm laws', [[2,32,3],[3,81,2],[5,125,4]], (b,p,a) => [
  `Solve log base ${b} of (x + ${a}) = ${Math.round(Math.log(p)/Math.log(b))}. Give x.`, p-a,
  `The argument must equal ${p}. Subtract ${a} to isolate x. The argument remains positive.`], [
  `Solve log₁₀(x + 6) − log₁₀(5) = log₁₀(20) for x.`, 94,
  `The quotient rule gives (x + 6)/5 = 20. Multiply by 5 and subtract 6. The argument x + 6 is positive.`]);
family('growth', 'Exponential models', [[120,2,3],[35,3,2],[90,2,4]], (n,k,t) => [
  `A digital archive begins with ${n} files. The file count is multiplied by ${k} each month. How many files are there after ${t} months?`, n*k**t,
  `Use ${n} × (${k}^${t}). The starting point is month zero.`], [
  `A file count triples every month. At the end of month 5 it is 3888. What was the count at the end of month 3?`, 432,
  `Work backwards through two monthly increases by dividing 3888 by 3².`]);
family('decay', 'Exponential models', [[640,2],[960,3],[480,4]], (n,t) => [
  `A signal starts at ${n} units. Its strength halves every 15 minutes. What is its strength after ${15*t} minutes?`, n/2**t,
  `There are ${t} complete intervals. Divide the starting strength by 2 to the power ${t}.`], [
  `A signal follows S(t) = 288 × (0.5)^(t/12), with t in minutes. How many minutes until its strength reaches 36?`, 36,
  `The target is one eighth of the initial strength. Three halvings take 3 × 12 minutes.`]);
family('range', 'Period and amplitude', [[3,4],[5,2],[2,7],[4,11]], (a,b) => [
  `What is the minimum value of y = ${b} − ${a} cos(3x) over all real x?`, b-a,
  `Cosine ranges from −1 to 1. The minimum occurs at cosine equal to 1, giving ${b} − ${a}.`]);
family('period', 'Period and amplitude', [[2],[3],[4]], a => [
  `With x in degrees, what is the smallest positive period in degrees of sin(${a}x)?`, 360/a,
  `The inner angle completes one cycle in 360°. Divide by the multiplier ${a}.`], [
  `A sinusoidal tide reaches consecutive high points at minute 17 and minute 77. What is its period in minutes?`, 60,
  `Consecutive peaks are one full cycle apart. Subtract 17 from 77.`]);
family('quadratic', 'Quadratic equations', [[2,5],[3,7],[4,9]], (a,b) => [
  `Find the larger root of x² − ${a+b}x + ${a*b} = 0.`, b,
  `The factors are (x − ${a}) and (x − ${b}). Compare their zeros.`], [
  `A rectangle has area 66 cm² and perimeter 34 cm. Find the longer side in centimetres.`, 11,
  `The sides sum to 17 and multiply to 66. The equation x² − 17x + 66 = 0 factors as (x − 6)(x − 11) = 0.`]);
family('distance', 'Coordinate geometry', [[3,4],[5,12],[8,15],[7,24]], (x,y) => [
  `Find the straight-line distance from (−2, 3) to (${x-2}, ${y+3}).`, Math.hypot(x,y),
  `The horizontal and vertical changes are ${x} and ${y}. Use the square root of their squared sum.`]);
family('inverse', 'Inverse functions', [[2,3,17],[3,1,13],[4,7,3],[5,8,18]], (a,b,y) => [
  `For f(x) = ${a}x + ${b}, find the input mapped to ${y}.`, (y-b)/a,
  `Undo the addition first. The required input is (${y} − ${b}) divided by ${a}.`]);
family('compose', 'Composite functions', [[2,4],[3,1],[5,-2],[4,3]], (a,x) => [
  `Let f(x) = ${a}x + 1 and g(x) = x². Evaluate g(f(${x})).`, (a*x+1)**2,
  `Apply f first to obtain ${a*x+1}. Then square that whole value.`]);
family('bound', 'Context and bounds', [[127,15],[283,12],[94,8],[201,25]], (n,k) => [
  `A courier must move ${n} crates. A trip can carry at most ${k} crates. What is the minimum whole number of trips?`, Math.ceil(n/k),
  `After ${Math.floor(n/k)} full trips there ${n%k === 1 ? "is" : "are"} ${n%k} ${n%k === 1 ? "crate" : "crates"} left. Include a final trip.`]);
family('conditional', 'Conditional probability', [[16,4],[25,15],[40,18]], (n,k) => [
  `Of 90 students, ${n} play chess and ${k} of these also play tennis. Find the probability a randomly selected chess player plays tennis. Give a decimal.`, k/n,
  `Restrict the denominator to the ${n} chess players. Divide ${k} by ${n}.`], [
  `A survey gives P(A) = 0.5 and P(A and B) = 0.16. Find P(B given A) as a decimal.`, 0.32,
  `Use P(A and B) divided by P(A), giving 0.16 ÷ 0.5. Independence is unnecessary.`]);
family('complement', 'Complement rule', [[2,0.2],[3,0.5],[4,0.1]], (n,p) => [
  `Each of ${n} independent sensors has probability ${p} of triggering. Find the probability that at least one triggers. Give a decimal.`, +(1-(1-p)**n).toFixed(6),
  `Subtract the probability of no triggers from 1. Each sensor stays silent with probability ${1-p}.`], [
  `A box holds 4 red and 6 blue counters. Draw a counter at random, replace it, mix and draw again. Give the probability of at least one red as a decimal.`, 0.64,
  `Both draws are blue with probability (6/10)². Subtract this from 1.`]);
family('joint', 'Independent events', [[0.6,0.3],[0.25,0.4],[0.8,0.7],[0.9,0.5]], (p,q) => [
  `Two independent events have probabilities ${p} and ${q}. Find the probability that exactly one event occurs. Give a decimal.`, +(p*(1-q)+q*(1-p)).toFixed(6),
  `Add the two disjoint cases. The first alone has probability ${+(p*(1-q)).toFixed(6)} and the second alone has probability ${+(q*(1-p)).toFixed(6)}.`]);
family('binomial', 'Binomial counts', [[3,0.2],[4,0.5],[5,0.4],[6,0.1]], (n,p) => [
  `Each of ${n} independent attempts succeeds with probability ${p}. What is the decimal probability of exactly one success?`, +(n*p*(1-p)**(n-1)).toFixed(6),
  `There are ${n} positions for the success. Compute ${n} × ${p} × (${1-p}^${n-1}).`]);
family('mean', 'Expected value', [[8,0.25,3],[15,0.2,2],[24,0.5,7],[50,0.1,8]], (prize,p,cost) => [
  `At a school fair, a game costs ${cost} tokens. It returns ${prize} tokens with probability ${p} and zero otherwise. Give the expected signed net change in tokens.`, prize*p-cost,
  `The expected return is ${prize*p} tokens. Subtract the entry cost of ${cost}.`]);
family('standard', 'Standard scores', [[60,4,66],[30,5,20],[72,8,74]], (mean,sd,x) => [
  `A distribution has mean ${mean} and standard deviation ${sd}. Find the z-score of ${x}.`, (x-mean)/sd,
  `Compute (${x} − ${mean}) divided by ${sd}. A negative result means below the mean.`], [
  `A score of 39 lies three points below the mean. The standard deviation is 2. What is the signed z-score?`, -1.5,
  `The signed deviation is −3. Divide by the standard deviation of 2.`]);
family('sample', 'Sample proportions', [[80,34],[125,60],[250,145]], (n,k) => [
  `Among ${n} commuters, ${k} cycle. What percentage cycle? Enter the number without the percent sign.`, +(100*k/n).toFixed(6),
  `Divide the count of cyclists by all ${n} commuters and multiply by 100.`], [
  `In a sample of 320 commuters, 112 do not cycle. What percentage cycle? Enter the number without the percent sign.`, 65,
  `Subtract 112 from 320, then divide the remaining 208 by 320 and multiply by 100.`]);
family('margin', 'Interval estimates', [[22,36],[45,59],[12,32]], (a,b) => [
  `A symmetric confidence interval extends from ${a}% to ${b}%. What is its margin of error in percentage points?`, (b-a)/2,
  `The margin is half the width. Divide ${b-a} percentage points by two.`], [
  `A symmetric confidence interval is centred at 75% and has an upper endpoint of 88%. Give its margin of error in percentage points.`, 13,
  `The distance from the centre to the upper endpoint is 88 − 75 percentage points.`]);
family('median', 'Data summaries', [[1,5,6,9],[4,4,8,20],[2,7,12,17]], (a,b,c,d) => [
  `Find the median of ${d}, ${b}, ${a}, ${c}.`, (b+c)/2,
  `Sort the four values and average the middle pair, ${b} and ${c}.`], [
  `The sorted data are 8, 9, x, 13, 100. Their median is 10. Find x.`, 10,
  `The middle of five sorted observations is the third entry. The value 10 fits between 9 and 13.`]);
family('sequence', 'Arithmetic sequences', [[7,3,8],[42,-3,9],[2,6,10]], (a,d,n) => [
  `An arithmetic sequence starts at ${a} with common difference ${d}. Find term number ${n}, counting the first term as 1.`, a+d*(n-1),
  `There are ${n-1} steps from the first term. Add ${n-1} × (${d}) to ${a}.`], [
  `The third term of an arithmetic sequence is 43 and the fifth term is 35. Find the seventh term.`, 27,
  `Each two-term step changes the value by 35 − 43 = −8. Apply that change once more to 35.`]);
family('series', 'Geometric sequences', [[2,3,4],[5,2,5],[8,0.5,4],[3,4,3]], (a,r,n) => [
  `A geometric sequence starts at ${a} with common ratio ${r}. Find the sum of its first ${n} terms.`, a*(1-r**n)/(1-r),
  `Sum the terms ${Array.from({length:n},(_,i)=>a*r**i).join(' + ')}.`]);
family('area', 'Area between curves', [[2,3],[4,2],[6,4]], (a,x) => [
  `Find the area between y = ${a}x + 3 and y = 3 from x = 0 to x = ${x}.`, a*x*x/2,
  `The vertical difference is ${a}x. The region is a triangle of base ${x} and height ${a*x}.`], [
  `Find the area enclosed by y = 20 − 2x, y = 2x and the vertical lines x = 0 and x = 10. Include both regions.`, 100,
  `The lines cross at x = 5. Each triangular region has base 5 and height 20, so add two areas of 50.`]);

module.exports = items;
