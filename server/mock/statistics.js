const { items, source } = require('./numerical')();
module.exports = items;

const summary = 'Measures of centre';
source('books', summary, 'Six readers finished 1, 2, 2, 4, 6 and 9 books last month.', [
  ['Find the mean number of books.',4,'Add the six counts to obtain 24 books and divide by six readers.'],
  ['Find the median.',3,'The two middle observations are 2 and 4. Take their average.'],
  ['Find the mode.',2,'Only the value 2 occurs twice. All other counts occur once.'],
  ['If the largest count is corrected to 15, find the new mean.',5,'The sum rises from 24 by 15 − 9. Divide the new total by six.'],
  ['What percentage of readers finished at least four books?',50,'The counts 4, 6 and 9 qualify. Express three out of six as a percentage.']
]);
source('classes', summary, 'Class A has 12 students with a mean mark of 70. Class B has 18 students with a mean mark of 80. Each student has one mark.', [
  ['Find the sum of marks in A.',840,'Multiply the class size of 12 by the mean of 70.'],
  ['Find the combined sum of marks.',2280,'Add the totals 12 × 70 and 18 × 80.'],
  ['Find the combined mean.',76,'Weight each class mean by enrolment, then divide 2280 by 30.'],
  ['By how much does an unweighted average of the two means underestimate the combined mean?',1,'The unweighted mean is (70 + 80)/2. Subtract this from 76.'],
  ['If one new student joins A with mark 96, find the new mean for A.',72,'Add 96 to the original 840 marks and divide by 13 students.']
]);
source('missing', summary, 'Five readings have mean 14. Four of them are 9, 11, 16 and 20.', [
  ['Find the sum of all five readings.',70,'Multiply the mean 14 by five observations.'],
  ['Find the missing reading.',14,'Subtract the known sum of 56 from the required total of 70.'],
  ['Find the median of the complete set.',14,'The sorted set is 9, 11, 14, 16, 20. Choose the third position.'],
  ['If the lowest reading is discarded, find the new mean.',15.25,'Subtract 9 from 70 and divide by four remaining readings.'],
  ['What sixth reading would raise the mean to 16?',26,'Six observations must total 96. Subtract the existing total of 70.']
]);
source('frequency', summary, 'In a tally of visits, the values 0, 1, 2 and 3 visits have frequencies 2, 4, 3 and 1 respectively.', [
  ['Find the number of observations.',10,'Sum the frequencies, 2 + 4 + 3 + 1.'],
  ['Find the total number of visits.',13,'Multiply each visit value by its frequency. Add 0 + 4 + 6 + 3.'],
  ['Find the mean number of visits.',1.3,'Divide the weighted sum of 13 visits by ten observations.'],
  ['Find the median number of visits.',1,'Both the fifth and sixth positions fall in the one-visit category.'],
  ['Find the fraction with more than one visit as a decimal.',0.4,'The two- and three-visit frequencies sum to four. Divide by ten.']
]);

const spread = 'Spread and position';
source('quartiles', spread, 'The ordered data are 2, 4, 6, 8, 10, 12, 14, 30. Define each quartile as the median of its half of the data.', [
  ['Find the lower quartile.',5,'The lower half is 2, 4, 6, 8. Average its middle values 4 and 6.'],
  ['Find the upper quartile.',13,'Average 12 and 14 in the upper half.'],
  ['Find the interquartile range.',8,'Subtract the lower quartile 5 from the upper quartile 13.'],
  ['Find the upper fence Q3 + 1.5 × IQR.',25,'Add 1.5 times the interquartile range of 8 to 13.'],
  ['How many observations exceed the upper fence Q3 + 1.5 × IQR?',1,'The upper fence is 25. Only the reading 30 exceeds it.']
]);
source('variance', spread, 'A complete population consists of the values 2, 4, 4 and 6.', [
  ['Find the population mean.',4,'The observations sum to 16. Divide by the population size of four.'],
  ['Find the sum of squared deviations from the mean.',8,'Square the deviations −2, 0, 0 and 2 then add them.'],
  ['Find the population variance.',2,'Divide the squared deviation sum of eight by the population size of four.'],
  ['Find the population standard deviation.',Math.sqrt(2),'Take the positive square root of the population variance 8/4.'],
  ['If these four observations were a sample, find the sample variance using the n − 1 denominator.',8/3,'Divide the squared deviation sum of eight by 4 − 1.']
]);
source('scaling', spread, 'A set of readings X has mean 12, standard deviation 3, minimum 5 and maximum 20. A new scale is Y = 4X − 7.', [
  ['Find the mean on the Y scale.',41,'Apply the linear transformation to the mean, 4 × 12 − 7.'],
  ['Find the standard deviation of Y.',12,'Translation leaves spread unchanged. Multiply 3 by the scale factor 4.'],
  ['Find the variance of Y.',144,'Multiply the original variance of 9 by the squared scale factor 16.'],
  ['Find the range of Y.',60,'The range of X is 20 − 5. Multiply by 4 since the shift cancels.'],
  ['What X value corresponds to Y = 53?',15,'Undo the shift and scale, (53 + 7)/4.']
]);
source('scores', spread, 'Exam A has mean 60 and standard deviation 10. Exam B has mean 75 and standard deviation 5. A student scores 75 on A and 80 on B.', [
  ['Find the student’s z-score on A.',1.5,'Subtract 60 from 75 and divide by 10.'],
  ['Find the student’s z-score on B.',1,'The score is five points above 75. Divide by the standard deviation of five.'],
  ['Find the difference in standardised scores, A minus B.',0.5,'Subtract the B z-score of 1 from the A z-score of 1.5.'],
  ['What B score would match the student’s standardised performance on A?',82.5,'Add 1.5 standard deviations of 5 to the B mean of 75.'],
  ['What A score is two standard deviations below its mean?',40,'Subtract twice the standard deviation 10 from 60.']
]);

const probability = 'Counting and probability';
source('bag', probability, 'A bag holds five red, three blue and two green counters. Each draw is uniform among the counters present. Give probabilities as decimals.', [
  ['Find the probability that the first is blue.',0.3,'Three of the ten counters are blue. Divide three by ten.'],
  ['Find the probability the first is not green.',0.8,'Subtract the probability 2/10 from one.'],
  ['Find the probability of two reds without replacement.',5/10*4/9,'After one red leaves, four reds remain among nine. Multiply 5/10 by 4/9.'],
  ['Find the probability of two greens with replacement and independent draws.',0.04,'The green probability returns to 2/10 each time. Square it.'],
  ['Find the probability of one red and one blue in two draws without replacement, in either order.',1/3,'Add the two possible orders, (5 × 3 + 3 × 5)/(10 × 9).']
]);
source('dice', probability, 'Two fair six-sided dice, one red and one blue, are rolled independently. Faces are numbered 1 to 6. Give probabilities as decimals.', [
  ['How many ordered outcomes are possible?',36,'Each of six red results can occur with six blue results. Multiply.'],
  ['Find the probability of a total of seven.',1/6,'For every red result there is one matching blue result. Divide six pairs by 36.'],
  ['Find the probability of a total of at least eleven.',3/36,'The pairs are (5,6), (6,5) and (6,6). Divide three by 36.'],
  ['Find the probability of at least one six.',11/36,'Both dice avoid six with probability (5/6)². Subtract that from one.'],
  ['Given a total of eight, find the probability the red die shows five.',0.2,'Red values 2 through 6 give five equally likely pairs. One has red five.']
]);
source('team', probability, 'There are eight students, three in year 11 and five in year 12. All students are distinct. When a pair is chosen at random, all unordered pairs are equally likely.', [
  ['How many different unordered pairs can be chosen?',28,'Multiply 8 by 7, then divide by two to remove duplicate orders.'],
  ['How many ways can captain and deputy be assigned to different students?',56,'The captain has eight choices and the deputy then has seven. Roles distinguish order.'],
  ['How many pairs contain one student from each year?',15,'Choose one of three and one of five. Multiply the independent choice counts.'],
  ['Find the decimal probability a random pair contains two year 12 students.',10/28,'Choose two of five in ten ways. Divide by the 28 possible pairs.'],
  ['How many groups of three can contain exactly two year 11 students?',15,'Choose two of three year 11 students in three ways and one of five year 12 students. Multiply.']
]);
source('union', probability, 'Of 120 visitors, 70 see exhibit A, 55 see exhibit B and 25 see both. A visitor is selected uniformly at random.', [
  ['Find the number who see at least one exhibit.',100,'Add 70 and 55 then subtract 25 because the overlap was counted twice.'],
  ['Find the number who see neither.',20,'Subtract the union count of 100 from 120.'],
  ['Find the number who see exactly one.',75,'The exclusive groups have 70 − 25 and 55 − 25 visitors. Add the results.'],
  ['Given that the visitor sees A, find the decimal probability they also see B.',25/70,'Restrict the sample to the 70 who see A. Of those, 25 see both.'],
  ['Find the decimal probability that the visitor sees B but not A.',0.25,'Remove the 25 in both from the 55 in B then divide by all 120 visitors.']
]);

const conditional = 'Conditional reasoning';
source('travel', conditional, 'Of 200 commuters, 80 travel by bus and the rest by rail. Twelve bus users and 18 rail users arrive late. Choose one commuter uniformly. Give probabilities as decimals.', [
  ['Find the probability of arriving late.',0.15,'Combine the late groups of 12 and 18 then divide by 200.'],
  ['Given a late arrival, find the probability of bus travel.',0.4,'Restrict attention to the 30 late commuters. Twelve use the bus.'],
  ['Given rail travel, find the probability of arriving on time.',0.85,'Of 120 rail users, 120 − 18 are on time. Divide by 120.'],
  ['Find the probability of both bus travel and late arrival.',0.06,'The joint event counts 12 commuters among all 200.'],
  ['How many bus users would be expected to arrive late under independence using the observed margins?',12,'Multiply 80 bus users by the overall late proportion 30/200.']
]);
source('factory', conditional, 'Line A makes 60% of components and line B makes the rest. A rejects 2% of its output and B rejects 5%. Choose a random component before inspection. Give probabilities as decimals.', [
  ['Find the probability it is from A and rejected.',0.012,'Multiply the A share 0.6 by its conditional rejection probability 0.02.'],
  ['Find the probability it is from B and rejected.',0.02,'Multiply the B share 0.4 by 0.05.'],
  ['Find the overall rejection probability.',0.032,'Add the disjoint rejection branches 0.012 and 0.020.'],
  ['Given rejection, find the probability the component came from A.',0.375,'Divide the A rejection branch 0.012 by all rejections 0.032.'],
  ['In 5000 components, find the expected number accepted.',4840,'The acceptance fraction is 1 − 0.032. Multiply by 5000.']
]);
source('forecast', conditional, 'In a model, 30% of days are rainy. A warning occurs on 80% of rainy days and 10% of dry days. Give probabilities as decimals.', [
  ['Find the probability of rain and a warning.',0.24,'Follow the rainy branch, 0.3 × 0.8.'],
  ['Find the probability of a warning on a randomly chosen day.',0.31,'Add rainy warnings and dry warnings, 0.3 × 0.8 + 0.7 × 0.1.'],
  ['Given a warning, find the probability of rain.',24/31,'Of the warning probability 0.31, the rainy part is 0.24. Divide.'],
  ['Find the probability of a dry day with no warning.',0.63,'Multiply dry probability 0.7 by the conditional no-warning probability 0.9.'],
  ['Given no warning, find the probability of rain.',6/69,'Rain without warning has probability 0.06. Divide by 1 − 0.31.']
]);
source('tree', conditional, 'A player wins round one with probability 0.6. After a win, their round-two win probability is 0.7. After a loss, it is 0.4. There are no draws. Give probabilities as decimals.', [
  ['Find the probability of two wins.',0.42,'Multiply the first win probability by the next conditional win probability, 0.6 × 0.7.'],
  ['Find the probability of two losses.',0.24,'Multiply 0.4 for the first loss by 1 − 0.4 for the next loss.'],
  ['Find the probability of exactly one win.',0.34,'Add the win-loss and loss-win branches, 0.6 × 0.3 + 0.4 × 0.4.'],
  ['Find the probability of winning round two.',0.58,'Add win-win and loss-win branches, 0.42 + 0.16.'],
  ['Given a win in round two, find the probability of a first-round win.',42/58,'Divide the probability of two wins, 0.42, by the probability of winning round two, 0.58.']
]);

const distribution = 'Random variables';
source('prizes', distribution, 'A game awards 0, 2 or 8 points with probabilities 0.5, 0.3 and 0.2 respectively. The entry cost is one point.', [
  ['Find expected points awarded before entry cost.',2.2,'Compute the weighted sum 0 × 0.5 + 2 × 0.3 + 8 × 0.2.'],
  ['Find expected net points per play.',1.2,'Subtract the certain cost of one from the mean award of 2.2.'],
  ['Find the decimal probability of a positive net score.',0.5,'The awards of two and eight exceed the cost. Sum 0.3 and 0.2.'],
  ['Find the expected squared award before entry cost.',14,'Square the awards first and weight them, 4 × 0.3 + 64 × 0.2.'],
  ['Find variance of points awarded.',9.16,'Subtract the squared mean 2.2² from the mean square 14.']
]);
source('binomial', distribution, 'A player takes four independent shots, each with success probability 0.25. Let X count successes. Give probabilities as decimals.', [
  ['Find the expected number of successes.',1,'Multiply four attempts by their common probability 0.25.'],
  ['Find the variance of X.',0.75,'The binomial variance is 4 × 0.25 × 0.75.'],
  ['Find the probability of zero successes.',0.75**4,'All four shots must fail. Raise the failure probability 0.75 to the fourth power.'],
  ['Find the probability of exactly two successes.',6*0.25**2*0.75**2,'There are six pairs of successful shots. Each pattern has probability 0.25² × 0.75².'],
  ['Find the probability of at least one success.',1-0.75**4,'Subtract the probability of four failures, 0.75⁴, from one.']
]);
source('uniform', distribution, 'Waiting time is uniformly distributed from 2 to 14 minutes. All intervals of equal length within these bounds have equal probability.', [
  ['Find the mean wait in minutes.',8,'Symmetry puts the mean halfway between 2 and 14.'],
  ['Find the decimal probability of waiting less than 5 minutes.',0.25,'The favourable interval has length 5 − 2 out of total length 12.'],
  ['Find the decimal probability of waiting between 6 and 12 minutes.',0.5,'Divide the interval length 12 − 6 by the total span of 12.'],
  ['Find the 75th percentile in minutes.',11,'Move 75% of the way along the 12-minute span starting at 2.'],
  ['Given the wait exceeds 8 minutes, find the decimal probability it exceeds 12.',1/3,'Restrict the span to 8 through 14. Divide the last two minutes by six.']
]);
source('normal', distribution, 'A normal distribution has mean 50 and standard deviation 4. For this exercise use 68% within one standard deviation and 95% within two.', [
  ['Find the lower endpoint of the central 95% interval.',42,'Subtract twice the standard deviation of four from 50.'],
  ['Find the percentage above 54.',16,'The 32% outside one standard deviation splits into two equal tails.'],
  ['Find the percentage below 42.',2.5,'The lower tail gets half of the 5% outside two standard deviations.'],
  ['Find the percentage between 54 and 58.',13.5,'The two bands between one and two standard deviations contain 95 − 68 percent. Halve this.'],
  ['Of 400 observations, how many are expected between 46 and 54?',272,'This interval lies within one standard deviation. Multiply 400 by 0.68.']
]);

const sampling = 'Sampling and surveys';
source('strata', sampling, 'A school has 300 junior, 180 middle and 120 senior students. A proportional stratified sample contains 60 students. Within each group selection is uniform without replacement.', [
  ['Find the population size.',600,'Add all three group sizes, 300 + 180 + 120.'],
  ['Find the percentage of the school sampled.',10,'Divide the sample size 60 by 600 and multiply by 100.'],
  ['Find the number of middle students sampled.',18,'Take 10% of the 180 middle students.'],
  ['Find the number of seniors sampled.',12,'Multiply the senior population of 120 by 60/600.'],
  ['Find the decimal inclusion probability for one specified junior.',0.1,'Thirty of 300 juniors are sampled uniformly. Divide 30 by 300.']
]);
source('response', sampling, 'A survey invites 500 residents. Exactly 320 reply. Of those responding, 200 support a proposal and the rest oppose it. All residents invited hold one of those two views.', [
  ['Find the response rate as a percentage.',64,'Divide the 320 replies by 500 invitations then multiply by 100.'],
  ['Find support among respondents as a percentage.',62.5,'Use respondents as the denominator, 100 × 200/320.'],
  ['Find the number of nonrespondents.',180,'Subtract 320 replies from 500 invitations.'],
  ['Find the minimum possible support percentage among everyone invited.',40,'If all missing responses oppose, only 200 of 500 support. Convert to percent.'],
  ['Find the maximum possible support percentage among everyone invited.',76,'If all 180 missing responses support, divide 380 by 500 and convert to percent.']
]);
source('means', sampling, 'Independent observations come from a population with mean 30 and standard deviation 12. Consider sample means.', [
  ['Find the expected sample mean for samples of size 36.',30,'An average of independent observations with common mean 30 retains that mean.'],
  ['Find the standard error of the mean at sample size 36.',2,'Divide the population standard deviation 12 by the square root of 36.'],
  ['Find the variance of the sample mean for samples of size 36.',4,'Divide population variance 12² by the sample size 36.'],
  ['Find the required sample size for a standard error of 1.5.',64,'Solve 12 divided by the square root of n equals 1.5. Square 12/1.5.'],
  ['For size 36, how many standard errors above the population mean is a sample mean of 35?',2.5,'The difference 35 − 30 is divided by the standard error of two.']
]);
source('proportion', sampling, 'A simple random sample of 400 independent responses includes 100 positive responses. Use the sample proportion p and the normal interval p ± 2√(p(1 − p)/400).', [
  ['Find p as a decimal.',0.25,'Divide the positive count 100 by the total sample size 400.'],
  ['Find the estimated standard error as a decimal.',Math.sqrt(0.1875/400),'Insert p = 0.25 into the square root of 0.25 × 0.75 divided by 400.'],
  ['Find the margin of error in percentage points.',200*Math.sqrt(0.1875/400),'Multiply the standard error by two and convert the proportion to percentage points.'],
  ['Find the upper interval endpoint as a decimal.',0.25+2*Math.sqrt(0.1875/400),'Add twice the unrounded standard error to 0.25.'],
  ['At the same p, what sample size halves the margin of error?',1600,'The margin varies inversely with the square root of sample size. Quadruple 400.']
]);

const association = 'Bivariate data';
source('line', association, 'For study times x between 1 and 8 hours, a fitted line predicts score y = 42 + 6x. A learner who studied 5 hours scored 76.', [
  ['Find the fitted score at 5 hours.',72,'Insert x = 5 into 42 + 6x.'],
  ['Find the residual, observed minus fitted, at 5 hours.',4,'Subtract the fitted 72 from the observed 76.'],
  ['Find the predicted score increase from 2 hours to 7 hours.',30,'Multiply the slope of six by the five-hour difference.'],
  ['At what study time in hours does the line predict 84?',7,'Solve 42 + 6x = 84 by subtracting 42 then dividing by six.'],
  ['Find the largest fitted score within the stated time range.',90,'The slope is positive, so evaluate 42 + 6 × 8 at the upper limit.']
]);
source('correlation', association, 'For paired observations, mean x is 10, mean y is 30, standard deviations are 2 for x and 5 for y, and correlation is −0.8. Use least squares with an intercept.', [
  ['Find the slope for predicting y from x.',-2,'Multiply the correlation by the ratio of standard deviations, −0.8 × 5/2.'],
  ['Find the intercept for predicting y from x.',50,'The line passes through (10, 30). Subtract the slope times mean x from mean y.'],
  ['Find predicted y at x = 12.',26,'A rise of two above mean x lowers fitted y by 2 × 2 from 30.'],
  ['Find the percentage of variation in y explained by the linear fit.',64,'Square the correlation and multiply by 100.'],
  ['Find the slope for predicting x from y.',-0.32,'Reverse the standard deviation ratio, using −0.8 × 2/5.']
]);
source('residuals', association, 'Observed values are 5, 8, 9 and 14. Model A predicts 6, 7, 10 and 13 in that order. Model B predicts 4, 9, 9 and 12. Use observed minus predicted residuals.', [
  ['Find the first residual for model A.',-1,'Subtract the prediction of six from the observed five.'],
  ['Find the sum of squared errors for model A.',4,'All four residuals have magnitude one. Square each and sum.'],
  ['Find mean absolute error for model B.',1,'The absolute residuals are 1, 1, 0 and 2. Divide their sum by four.'],
  ['Find mean squared error for B using all four observations as the denominator.',1.5,'Divide 1² + (−1)² + 0² + 2² by four.'],
  ['By how much does B’s sum of squared errors exceed A’s?',2,'Subtract the sum for A, four, from the sum for B, six.']
]);
source('paired', association, 'The same four participants complete a task twice. First times in seconds are 30, 40, 35, 45. Second times in the same order are 28, 33, 36, 39. Define improvement as first minus second.', [
  ['Find the largest improvement in seconds.',7,'Paired improvements are 2, 7, −1 and 6. Select the largest.'],
  ['Find the mean improvement in seconds.',3.5,'Add the signed changes 2 + 7 − 1 + 6 and divide by four.'],
  ['Find the median improvement in seconds.',4,'Order the changes −1, 2, 6, 7 and average the middle pair.'],
  ['Find the percentage of participants who improved.',75,'Three of four signed differences are positive. Convert 3/4 to percent.'],
  ['Find the range of signed improvements in seconds.',8,'Subtract the lowest improvement, −1, from the highest, 7.']
]);

const time = 'Time series';
source('moving', time, 'Sales from Monday to Friday are 10, 14, 12, 20 and 16 units. A centred three-day moving average uses the day and its two immediate neighbours.', [
  ['Find Tuesday’s centred average.',12,'Use Monday through Wednesday, (10 + 14 + 12)/3.'],
  ['Find Wednesday’s centred average.',46/3,'Slide the window to Tuesday through Thursday. Divide 14 + 12 + 20 by three.'],
  ['Find Thursday’s centred average.',16,'Average Wednesday through Friday, (12 + 20 + 16)/3.'],
  ['How many centred three-day averages can be computed from these observations?',3,'The first and last days lack a neighbour. Subtract two from five.'],
  ['Find Thursday’s actual sales minus its centred average.',4,'Subtract the smoothed estimate of 16 from the actual value of 20.']
]);
source('season', time, 'A multiplicative quarterly model has seasonal factors 0.8, 1.1, 1.2 and 0.9 for quarters one through four. The underlying quarterly trend level is 200 units throughout this year.', [
  ['Find the quarter-one forecast in units.',160,'Multiply the trend 200 by the first seasonal factor of 0.8.'],
  ['Find the quarter-three forecast in units.',240,'Apply the third-quarter multiplier 1.2 to 200.'],
  ['Find the percentage by which quarter two is forecast above trend.',10,'The factor exceeds one by 0.1. Convert the excess to percent.'],
  ['If actual quarter-four sales are 198, find the deseasonalised figure.',220,'Remove the seasonal effect by dividing 198 by 0.9.'],
  ['Find the forecast total across the four quarters.',800,'The four seasonal factors sum to four. Multiply their sum by the common trend 200.']
]);
source('trend', time, 'A monthly additive model has trend T = 120 + 3t, where January is t = 1. Seasonal adjustments are −10 for January, +5 for February and +8 for March. Actual February sales are 140.', [
  ['Find the January trend before seasonal adjustment.',123,'Use t = 1 in 120 + 3t.'],
  ['Find the January forecast after seasonal adjustment.',113,'Add the January adjustment of −10 to the trend value 123.'],
  ['Find the February forecast error, actual minus forecast.',9,'Subtract the February forecast 120 + 6 + 5 from 140.'],
  ['Find February’s deseasonalised actual sales.',135,'Remove the additive seasonal contribution by subtracting five from 140.'],
  ['Find the forecast change from January to March.',24,'Compare March’s 120 + 9 + 8 with January’s 120 + 3 − 10.']
]);
source('growth', time, 'A series has annual values 100, 120, 108 and 135 in chronological order. Use the previous value as the percentage base for each annual change.', [
  ['Find the percentage rise in the first interval.',20,'Divide 120 − 100 by 100 and multiply by 100.'],
  ['Find the signed percentage change in the second interval.',-10,'Compare the decrease of 12 to the previous level of 120. Convert to percent with its sign.'],
  ['Find the percentage rise in the last interval.',25,'The rise is 27 on a base of 108. Divide and convert to percent.'],
  ['Find the overall percentage increase across all three intervals.',35,'Compare endpoints 135 and 100. Divide their difference by 100 and convert to percent.'],
  ['Find the constant annual compound growth rate as a percentage over all three intervals.',(Math.cbrt(1.35)-1)*100,'Take the cube root of the total growth factor 135/100. Subtract one and multiply by 100.']
]);
