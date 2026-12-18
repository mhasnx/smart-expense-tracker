export interface Category {
  id: string
  user_id: string
  name: string
  type: 'income' | 'expense'
  icon: string
  color: string
}

export interface Transaction {
  id: string
  user_id: string
  amount: number
  type: 'income' | 'expense'
  category_id?: string | null
  date: string
  description?: string | null
  payment_method?: string | null
  created_at?: string
}

export interface Budget {
  id: string
  user_id: string
  category_id: string
  month_year: string
  amount: number
}

export interface SavingsGoal {
  id: string
  user_id: string
  title: string
  target_amount: number
  current_amount: number
  deadline?: string | null
}