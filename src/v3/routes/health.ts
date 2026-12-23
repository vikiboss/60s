import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { MetaSchema } from '../schemas/common.ts'
import { ErrorSchema } from '../schemas/error.ts'

const HealthResultSchema = z.object({
  basicInfo: z.object({
    height: z.string(),
    weight: z.string(),
    gender: z.string(),
    age: z.string(),
  }),
  bmi: z.object({
    value: z.number(),
    category: z.string(),
    evaluation: z.string(),
    risk: z.string(),
  }),
  weightAssessment: z.object({
    idealWeightRange: z.string(),
    standardWeight: z.string(),
    status: z.string(),
    adjustment: z.string(),
  }),
  metabolism: z.object({
    bmr: z.string(),
    tdee: z.string(),
    recommendedCalories: z.string(),
    weightLossCalories: z.string(),
    weightGainCalories: z.string(),
  }),
  bodySurfaceArea: z.object({
    value: z.string(),
    formula: z.string(),
  }),
  bodyFat: z.object({
    percentage: z.string(),
    category: z.string(),
    fatWeight: z.string(),
    leanWeight: z.string(),
  }),
  healthAdvice: z.object({
    dailyWaterIntake: z.string(),
    exerciseRecommendation: z.string(),
    nutritionAdvice: z.string(),
    healthTips: z.array(z.string()),
  }),
  idealMeasurements: z.object({
    chest: z.string(),
    waist: z.string(),
    hip: z.string(),
    note: z.string(),
  }),
  disclaimer: z.string(),
})

const route = createRoute({
  method: 'get',
  path: '/tool/health',
  summary: '健康评估',
  description: '根据身高、体重、年龄和性别计算 BMI、基础代谢、体脂率等健康指标。',
  request: {
    query: z.object({
      height: z.coerce.number().min(50).max(300).openapi({ description: '身高（cm），范围 50-300' }),
      weight: z.coerce.number().min(10).max(300).openapi({ description: '体重（kg），范围 10-300' }),
      age: z.coerce.number().int().min(1).max(150).openapi({ description: '年龄，范围 1-150' }),
      gender: z.enum(['male', 'female']).openapi({ description: '性别：male 或 female' }),
    }),
  },
  responses: {
    200: {
      description: '健康评估结果',
      content: {
        'application/json': {
          schema: z.object({ data: HealthResultSchema, meta: MetaSchema }),
        },
        'text/plain': { schema: z.string() },
        'text/markdown': { schema: z.string() },
      },
    },
    400: {
      description: '参数错误',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
})

interface HealthParams {
  height: number
  weight: number
  gender: 'male' | 'female'
  age: number
}

function getBMICategory(bmi: number) {
  if (bmi < 18.5) {
    return { category: '体重过轻', evaluation: '体重不足，需要适当增重', risk: '营养不良风险' }
  }
  if (bmi < 24) {
    return { category: '正常体重', evaluation: '体重正常，保持良好', risk: '健康风险较低' }
  }
  if (bmi < 28) {
    return { category: '超重', evaluation: '体重超重，建议减重', risk: '慢性病风险增加' }
  }
  return { category: '肥胖', evaluation: '肥胖状态，需要积极减重', risk: '高血压、糖尿病等疾病风险显著增加' }
}

function getIdealWeight(height: number) {
  const heightInM = height / 100
  return {
    min: Math.round(18.5 * heightInM * heightInM * 10) / 10,
    max: Math.round(24 * heightInM * heightInM * 10) / 10,
  }
}

function calculateBMR(weight: number, height: number, age: number, gender: string) {
  return gender === 'male'
    ? 88.362 + 13.397 * weight + 4.799 * height - 5.677 * age
    : 447.593 + 9.247 * weight + 3.098 * height - 4.33 * age
}

function estimateBodyFat(bmi: number, age: number, gender: string, weight: number) {
  let percentage = gender === 'male' ? 1.2 * bmi + 0.23 * age - 16.2 : 1.2 * bmi + 0.23 * age - 5.4
  percentage = Math.max(3, Math.min(50, percentage))
  const rounded = Math.round(percentage * 10) / 10
  const fatWeight = Math.round((rounded / 100) * weight * 10) / 10
  const leanWeight = Math.round((weight - fatWeight) * 10) / 10

  let category: string
  if (gender === 'male') {
    if (rounded < 10) category = '极低'
    else if (rounded < 15) category = '正常'
    else if (rounded < 20) category = '略高'
    else category = '过高'
  } else {
    if (rounded < 16) category = '极低'
    else if (rounded < 24) category = '正常'
    else if (rounded < 30) category = '略高'
    else category = '过高'
  }

  return {
    percentage: rounded.toString(),
    category,
    fatWeight: fatWeight.toString(),
    leanWeight: leanWeight.toString(),
  }
}

function getWeightStatus(weight: number, idealWeight: { min: number; max: number }) {
  if (weight < idealWeight.min) return '体重偏轻'
  if (weight > idealWeight.max) return '体重偏重'
  return '体重正常'
}

function getWeightAdjustment(weight: number, idealWeight: { min: number; max: number }) {
  if (weight < idealWeight.min) return `建议增重 ${(idealWeight.min - weight).toFixed(1)}kg`
  if (weight > idealWeight.max) return `建议减重 ${(weight - idealWeight.max).toFixed(1)}kg`
  return '保持当前体重'
}

function getWaterIntake(weight: number, age: number, gender: string) {
  let baseIntake = weight * 32
  if (age >= 65) baseIntake *= 0.9
  else if (age >= 50) baseIntake *= 0.95
  else if (age <= 25) baseIntake *= 1.05
  if (gender === 'male') baseIntake *= 1.05

  const intake = Math.round(baseIntake / 250) * 250
  const cups = Math.round(intake / 250)
  let tips = `${intake}ml (约 ${cups} 杯水)`
  if (age >= 65) tips += '，老年人应少量多次，避免一次性大量饮水'
  else if (age <= 30) tips += '，运动时需额外补充 500-1000ml'
  return tips
}

function getExerciseAdvice(bmi: number, age: number, gender: string) {
  let baseAdvice = ''
  if (bmi < 18.5) baseAdvice = '适度的力量训练有助于增强体质'
  else if (bmi < 24) baseAdvice = '继续保持运动习惯，有氧运动和力量训练相结合效果更佳'
  else if (bmi < 28) baseAdvice = '适当增加运动量，有氧运动有助于体重管理'
  else baseAdvice = '可以从轻度运动开始，如散步、游泳等低冲击运动'

  let ageAdvice = ''
  if (age <= 30) ageAdvice = '年轻人可选择多样化的运动方式，建议每周运动 3-5 次'
  else if (age <= 50) ageAdvice = '成年人推荐每周 150 分钟中等强度运动，如快走、游泳、骑车等'
  else if (age <= 65) ageAdvice = '中年人适合低冲击运动，注意运动前的热身和运动后的放松'
  else ageAdvice = '老年人以维持日常活动能力为主，可选择太极、散步等温和运动'

  let genderTip = ''
  if (gender === 'male' && age >= 40) genderTip = '，注意心血管健康'
  else if (gender === 'female' && age >= 45) genderTip = '，适度的负重运动有益骨骼健康'

  return `${baseAdvice}。${ageAdvice}${genderTip}`
}

function getNutritionAdvice(bmiCategory: string, gender: string, age: number) {
  let baseAdvice = ''
  switch (bmiCategory) {
    case '体重过轻':
      baseAdvice = '建议增加优质蛋白质摄入，如鱼、蛋、奶制品，可适当增加餐次'
      break
    case '正常体重':
      baseAdvice = '保持均衡饮食，三大营养素合理搭配，定时定量进餐'
      break
    case '超重':
      baseAdvice = '适当控制总热量，多吃蔬菜水果，减少高糖高脂食物'
      break
    case '肥胖':
      baseAdvice = '控制热量摄入，选择营养密度高的食物，可考虑咨询营养专家'
      break
    default:
      baseAdvice = '均衡营养，规律饮食'
  }

  const specialTips: string[] = []
  if (age <= 30) specialTips.push('年轻人新陈代谢较快，可适当增加能量摄入')
  else if (age <= 50) specialTips.push('成年人注重抗氧化营养素，多吃深色蔬菜和水果')
  else specialTips.push('中老年人适当补充钙质和维生素 D，选择易消化的食物')

  if (gender === 'male') {
    specialTips.push('男性可适当增加蛋白质摄入')
  } else {
    if (age >= 20 && age <= 50) specialTips.push('女性注意铁质和叶酸的补充')
    if (age >= 45) specialTips.push('更年期女性可适量增加豆制品摄入')
  }

  return `${baseAdvice}${specialTips.length ? `。${specialTips.join('，')}` : ''}`
}

function getHealthTips(bmi: number, age: number, gender: string) {
  const tips = ['保持充足睡眠，成年人建议每天 7-9 小时', '定期体检有助于早期发现健康问题', '保持良好心态，适当释放压力']
  if (bmi < 18.5) tips.push('体重偏轻时注意营养均衡，避免过度疲劳')
  else if (bmi >= 24) {
    tips.push('控制饮食量，养成细嚼慢咽的习惯')
    tips.push('减少久坐时间，适当增加日常活动')
  }

  if (age <= 30) {
    tips.push('年轻人要注意作息规律，合理安排工作与休息')
    tips.push('长时间用眼后适当休息，保护视力')
  } else if (age <= 50) {
    tips.push('中年人关注心血管健康，适当运动')
    tips.push('注意钙质补充，预防骨质疏松')
  } else {
    tips.push('老年人注意居家安全，预防跌倒')
    tips.push('保持社交活动，维护心理健康')
  }

  if (gender === 'female') {
    if (age >= 45) tips.push('更年期女性可关注骨骼健康')
    else if (age >= 20 && age <= 40) tips.push('育龄期女性注意营养摄入的均衡性')
  } else if (age >= 40) {
    tips.push('中年男性适当关注前列腺健康')
    tips.push('戒烟限酒有益心血管健康')
  }

  tips.push('培养兴趣爱好，保持积极的生活态度')
  tips.push('多饮水，成年人每天 1500-2000ml 为宜')
  return tips
}

function getIdealMeasurements(height: number, gender: string) {
  if (gender === 'male') {
    return {
      chest: `${Math.round(height * 0.48)}cm`,
      waist: `${Math.round(height * 0.42)}cm`,
      hip: `${Math.round(height * 0.47)}cm`,
      note: '男性理想三围参考标准',
    }
  }
  return {
    chest: `${Math.round(height * 0.51)}cm`,
    waist: `${Math.round(height * 0.37)}cm`,
    hip: `${Math.round(height * 0.53)}cm`,
    note: '女性理想三围参考标准',
  }
}

function calculateHealth({ height, weight, gender, age }: HealthParams) {
  const heightInM = height / 100
  const bmi = weight / (heightInM * heightInM)
  const bmiCategory = getBMICategory(bmi)
  const idealWeight = getIdealWeight(height)
  const standardWeight = Math.round((height - 105) * 10) / 10
  const bmr = calculateBMR(weight, height, age, gender)
  const tdee = bmr * 1.6
  const bsa = Math.round(0.007184 * Math.pow(weight, 0.425) * Math.pow(height, 0.725) * 100) / 100
  const bodyFat = estimateBodyFat(bmi, age, gender, weight)
  const measurements = getIdealMeasurements(height, gender)

  return {
    basicInfo: {
      height: `${height}cm`,
      weight: `${weight}kg`,
      gender: gender === 'male' ? '男性' : '女性',
      age: `${age}岁`,
    },
    bmi: {
      value: Math.round(bmi * 100) / 100,
      category: bmiCategory.category,
      evaluation: bmiCategory.evaluation,
      risk: bmiCategory.risk,
    },
    weightAssessment: {
      idealWeightRange: `${idealWeight.min}-${idealWeight.max}kg`,
      standardWeight: `${standardWeight}kg`,
      status: getWeightStatus(weight, idealWeight),
      adjustment: getWeightAdjustment(weight, idealWeight),
    },
    metabolism: {
      bmr: `${Math.round(bmr)} 卡路里/天`,
      tdee: `${Math.round(tdee)} 卡路里/天`,
      recommendedCalories: `${Math.round(tdee)} 卡路里/天`,
      weightLossCalories: `${Math.round(tdee - 500)} 卡路里/天`,
      weightGainCalories: `${Math.round(tdee + 300)} 卡路里/天`,
    },
    bodySurfaceArea: { value: `${bsa}m²`, formula: 'Du Bois 公式' },
    bodyFat: {
      percentage: `${bodyFat.percentage}%`,
      category: bodyFat.category,
      fatWeight: `${bodyFat.fatWeight}kg`,
      leanWeight: `${bodyFat.leanWeight}kg`,
    },
    healthAdvice: {
      dailyWaterIntake: getWaterIntake(weight, age, gender),
      exerciseRecommendation: getExerciseAdvice(bmi, age, gender),
      nutritionAdvice: getNutritionAdvice(bmiCategory.category, gender, age),
      healthTips: getHealthTips(bmi, age, gender),
    },
    idealMeasurements: measurements,
    disclaimer: '结果基于通用公式和统计数据，仅供参考，不能替代专业医疗建议。如有健康问题，请咨询医生。',
  }
}

export const healthRouter = new OpenAPIHono<V3Env>()

healthRouter.openapi(route, async (c) => {
  const { height, weight, age, gender } = c.req.valid('query')
  if (gender !== 'male' && gender !== 'female') {
    throw new HTTPException(400, { message: '参数 gender 必须是 "male" 或 "female"' })
  }
  const data = calculateHealth({ height, weight, age, gender })

  return respondJson(c, data, {
    text: (value) =>
      [
        `身高 ${value.basicInfo.height} 体重 ${value.basicInfo.weight} ${value.basicInfo.gender} ${value.basicInfo.age}`,
        `BMI: ${value.bmi.value} (${value.bmi.category}) - ${value.bmi.evaluation}`,
        `体重状态: ${value.weightAssessment.status}`,
        `理想体重: ${value.weightAssessment.idealWeightRange}`,
        `基础代谢: BMR ${value.metabolism.bmr} | TDEE ${value.metabolism.tdee}`,
        `卡路里: 维持 ${value.metabolism.recommendedCalories} 减重 ${value.metabolism.weightLossCalories} 增重 ${value.metabolism.weightGainCalories}`,
        `体脂率: ${value.bodyFat.percentage} (${value.bodyFat.category}) 脂肪 ${value.bodyFat.fatWeight} 瘦体重 ${value.bodyFat.leanWeight}`,
        `体表面积: ${value.bodySurfaceArea.value}`,
        `参考三围: 胸 ${value.idealMeasurements.chest} 腰 ${value.idealMeasurements.waist} 臀 ${value.idealMeasurements.hip}`,
        `饮水: ${value.healthAdvice.dailyWaterIntake}`,
        `运动: ${value.healthAdvice.exerciseRecommendation}`,
        `营养: ${value.healthAdvice.nutritionAdvice}`,
        `调整: ${value.weightAssessment.adjustment}`,
        value.disclaimer,
      ].join('\n'),
    markdown: (value) =>
      `# 健康评估报告\n\n## 基本信息\n\n| 项目 | 数值 |\n|------|------|\n| **身高** | ${value.basicInfo.height} |\n| **体重** | ${value.basicInfo.weight} |\n| **性别** | ${value.basicInfo.gender} |\n| **年龄** | ${value.basicInfo.age} |\n\n## 体质指数 (BMI)\n\n**BMI**: ${value.bmi.value} | **${value.bmi.category}**\n\n*${value.bmi.evaluation}*\n\n- 健康风险: ${value.bmi.risk}\n\n## 体重评估\n\n- **当前状态**: ${value.weightAssessment.status}\n- **理想体重范围**: ${value.weightAssessment.idealWeightRange}\n- **标准体重**: ${value.weightAssessment.standardWeight}\n- **调整建议**: ${value.weightAssessment.adjustment}\n\n## 代谢与热量\n\n| 指标 | 数值 |\n|------|------|\n| **基础代谢率 (BMR)** | ${value.metabolism.bmr} |\n| **每日总消耗 (TDEE)** | ${value.metabolism.tdee} |\n| **维持体重卡路里** | ${value.metabolism.recommendedCalories} |\n| **减重卡路里** | ${value.metabolism.weightLossCalories} |\n| **增重卡路里** | ${value.metabolism.weightGainCalories} |\n\n## 体脂与身体组成\n\n- **体脂率**: ${value.bodyFat.percentage} (${value.bodyFat.category})\n- **脂肪重量**: ${value.bodyFat.fatWeight}\n- **瘦体重**: ${value.bodyFat.leanWeight}\n- **体表面积**: ${value.bodySurfaceArea.value} (${value.bodySurfaceArea.formula})\n\n## 理想三围参考\n\n| 部位 | 尺寸 |\n|------|------|\n| **胸围** | ${value.idealMeasurements.chest} |\n| **腰围** | ${value.idealMeasurements.waist} |\n| **臀围** | ${value.idealMeasurements.hip} |\n\n*${value.idealMeasurements.note}*\n\n## 个性化健康建议\n\n- **每日饮水**: ${value.healthAdvice.dailyWaterIntake}\n- **运动建议**: ${value.healthAdvice.exerciseRecommendation}\n- **营养建议**: ${value.healthAdvice.nutritionAdvice}\n\n### 健康提示\n\n${value.healthAdvice.healthTips.map((tip) => `- ${tip}`).join('\n')}\n\n---\n\n**免责声明**: ${value.disclaimer}`,
  })
})
