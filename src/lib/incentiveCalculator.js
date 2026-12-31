/**
 * Branch-wise Weekly & Monthly Incentive Calculator (Ahmedabad & Chennai)
 * Based on CorporateMart December Incentive Policy.
 */

const AHMEDABAD_WEEKLY_SLABS = [
  { minSalary: 0, maxSalary: 20000, label: '15,000 – 20,000', targetA: 25000, incentiveA: 1250, targetB: 30000, incentiveB: 2100 },
  { minSalary: 20001, maxSalary: 30000, label: '20,001 – 30,000', targetA: 35000, incentiveA: 1750, targetB: 40000, incentiveB: 2800 },
  { minSalary: 30001, maxSalary: 40000, label: '30,001 – 40,000', targetA: 45000, incentiveA: 2250, targetB: 55000, incentiveB: 3850 },
  { minSalary: 40001, maxSalary: 50000, label: '40,001 – 50,000', targetA: 55000, incentiveA: 2750, targetB: 65000, incentiveB: 4550 },
  { minSalary: 50001, maxSalary: Infinity, label: '50,001 – 75,000', targetA: 65000, incentiveA: 3250, targetB: 90000, incentiveB: 6300 },
];

const CHENNAI_WEEKLY_SLABS = [
  { minSalary: 0, maxSalary: 30000, label: '25,001 – 30,000', targetA: 35000, incentiveA: 1750, targetB: 40000, incentiveB: 2800 },
  { minSalary: 30001, maxSalary: 40000, label: '30,001 – 40,000', targetA: 45000, incentiveA: 2250, targetB: 55000, incentiveB: 3850 },
  { minSalary: 40001, maxSalary: 50000, label: '40,001 – 50,000', targetA: 55000, incentiveA: 2750, targetB: 65000, incentiveB: 4550 },
  { minSalary: 50001, maxSalary: Infinity, label: '50,001 – 75,000', targetA: 65000, incentiveA: 3250, targetB: 90000, incentiveB: 6300 },
];

const AHMEDABAD_MONTHLY_SLABS = [
  { slab: '2nd Slab', maxExcess: 80000, rate: 0.10, upperLabel: 'Up to ₹80,000' },
  { slab: '3rd Slab', maxExcess: 150000, rate: 0.20, upperLabel: 'Up to ₹1,50,000' },
  { slab: '4th Slab', maxExcess: 250000, rate: 0.30, upperLabel: 'Up to ₹2,50,000' },
  { slab: '5th Slab', maxExcess: Infinity, rate: 0.35, upperLabel: '₹3,50,000 & above' },
];

const CHENNAI_MONTHLY_SLABS = [
  { slab: '2nd Slab', maxExcess: 100000, rate: 0.10, upperLabel: 'Up to ₹1,00,000' },
  { slab: '3rd Slab', maxExcess: 180000, rate: 0.20, upperLabel: 'Up to ₹1,80,000' },
  { slab: '4th Slab', maxExcess: 260000, rate: 0.30, upperLabel: 'Up to ₹2,60,000' },
  { slab: '5th Slab', maxExcess: Infinity, rate: 0.35, upperLabel: '₹3,50,000 & above' },
];

function getWeeklyBracket(branch, salary) {
  const isChennai = String(branch || '').trim().toLowerCase() === 'chennai';
  const table = isChennai ? CHENNAI_WEEKLY_SLABS : AHMEDABAD_WEEKLY_SLABS;
  return table.find((row) => salary >= row.minSalary && salary <= row.maxSalary) || table[0];
}

function calculateWeeklyIncentive({ branch, salary, achievement }) {
  const bracket = getWeeklyBracket(branch, salary);
  const ach = Number(achievement || 0);

  if (ach >= bracket.targetB) {
    return {
      bracketLabel: bracket.label,
      targetA: bracket.targetA,
      targetB: bracket.targetB,
      slabQualified: 'Slab B (7%)',
      slabCode: 'SLAB_B',
      incentiveAmount: bracket.incentiveB,
    };
  }
  if (ach >= bracket.targetA) {
    return {
      bracketLabel: bracket.label,
      targetA: bracket.targetA,
      targetB: bracket.targetB,
      slabQualified: 'Slab A (5%)',
      slabCode: 'SLAB_A',
      incentiveAmount: bracket.incentiveA,
    };
  }
  return {
    bracketLabel: bracket.label,
    targetA: bracket.targetA,
    targetB: bracket.targetB,
    slabQualified: 'Not Qualified',
    slabCode: 'NONE',
    incentiveAmount: 0,
  };
}

function calculateMonthlyIncentive({ branch, salary, achievement }) {
  const isChennai = String(branch || '').trim().toLowerCase() === 'chennai';
  const slabs = isChennai ? CHENNAI_MONTHLY_SLABS : AHMEDABAD_MONTHLY_SLABS;
  const ach = Number(achievement || 0);
  const baseTarget4x = Math.round(salary * 4);
  const excess = Math.max(0, ach - baseTarget4x);

  if (excess <= 0) {
    return {
      baseTarget4x,
      excessOver4x: 0,
      slabQualified: '1st Slab (Nil)',
      slabCode: 'SLAB_1',
      ratePercent: 0,
      incentiveAmount: 0,
    };
  }

  const matched = slabs.find((s) => excess <= s.maxExcess) || slabs[slabs.length - 1];
  const incentiveAmount = Math.round(excess * matched.rate);

  return {
    baseTarget4x,
    excessOver4x: Math.round(excess),
    slabQualified: `${matched.slab} (${Math.round(matched.rate * 100)}%)`,
    slabCode: matched.slab.toUpperCase().replace(/\s+/g, '_'),
    ratePercent: Math.round(matched.rate * 100),
    incentiveAmount,
  };
}

/**
 * Compute full weekly + monthly incentive summary for a BDM.
 */
function calculateBdmIncentives({
  branch = 'Ahmedabad',
  salary = 0,
  salesTarget = 0,
  weeklyAchievements = [],
  monthlyAchievement = 0,
}) {
  const normalizedBranch = String(branch || '').trim().toLowerCase() === 'chennai' ? 'Chennai' : 'Ahmedabad';
  const explicitSalary = Number(salary || 0);
  const derivedSalary = Math.round((Number(salesTarget || 0) || 0) / 4);
  const effectiveSalary = explicitSalary > 0 ? explicitSalary : derivedSalary;
  const isSalaryDerived = explicitSalary <= 0;

  const weekly = (weeklyAchievements || []).map((w, idx) => {
    const ach = Math.round(Number(w.achievement || 0));
    const res = calculateWeeklyIncentive({
      branch: normalizedBranch,
      salary: effectiveSalary,
      achievement: ach,
    });
    return {
      label: w.label || `Week ${idx + 1}`,
      achievement: ach,
      ...res,
    };
  });

  const totalWeeklyIncentive = weekly.reduce((sum, w) => sum + w.incentiveAmount, 0);
  const monthly = calculateMonthlyIncentive({
    branch: normalizedBranch,
    salary: effectiveSalary,
    achievement: monthlyAchievement,
  });

  return {
    branch: normalizedBranch,
    salary: Math.round(effectiveSalary),
    isSalaryDerived,
    weeklyBracket: getWeeklyBracket(normalizedBranch, effectiveSalary).label,
    weekly,
    totalWeeklyIncentive,
    monthly: {
      achievement: Math.round(Number(monthlyAchievement || 0)),
      ...monthly,
    },
    totalIncentive: totalWeeklyIncentive + monthly.incentiveAmount,
  };
}

module.exports = {
  calculateBdmIncentives,
  calculateWeeklyIncentive,
  calculateMonthlyIncentive,
};
