import { z } from 'zod'
import type { StrategyBucket, StrategyLeaf } from '@/types'

const AssetTypeEnum = z.enum([
  'STOCK',
  'ETF',
  'CASH',
  'FIXED_INCOME',
  'WEALTH_INSURANCE',
  'CRYPTO',
  'STRUCTURED',
  'TIME_DEPOSIT',
  'DERIVATIVE',
])

export const StrategyLeafSchema: z.ZodType<StrategyLeaf> = z.object({
  id: z.string().min(1).max(100),
  label: z.string().min(1).max(120),
  weight: z.number().min(0).max(1),
  assetType: AssetTypeEnum.optional(),
  ticker: z.string().max(20).optional(),
  tickers: z.array(z.string().min(1).max(20)).optional(),
  keywords: z.array(z.string().min(1).max(60)).optional(),
})

export const StrategyBucketSchema: z.ZodType<StrategyBucket> = z.lazy(() =>
  z.object({
    id: z.string().min(1).max(100),
    label: z.string().min(1).max(120),
    weight: z.number().min(0).max(1),
    children: z.array(z.union([StrategyBucketSchema, StrategyLeafSchema])).min(1),
  })
)

export const CreateStrategySchema = z.object({
  portfolioId: z.string().min(1),
  name: z.string().min(1).max(120),
  description: z.string().max(500).nullable().optional(),
  tree: StrategyBucketSchema,
})

export const UpdateStrategySchema = z.object({
  name: z.string().min(1).max(120).optional(),
  description: z.string().max(500).nullable().optional(),
  tree: StrategyBucketSchema.optional(),
})

export const ActivateStrategySchema = z.object({
  portfolioId: z.string().min(1),
  strategyId: z.string().min(1),
  isPreset: z.boolean().optional(),
})

export const EvaluateStrategySchema = z.object({
  portfolioId: z.string().min(1),
  strategy: z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    description: z.string().nullable().optional(),
    isActive: z.boolean().optional(),
    portfolioId: z.string().optional(),
    tree: StrategyBucketSchema,
  }),
})
