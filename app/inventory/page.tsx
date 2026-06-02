"use client"

import { useState } from "react"
import { Plus, AlertTriangle, Pencil, TrendingUp, ClipboardList, CheckCircle, Trophy } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

interface InventoryItem {
  id: number
  name: string
  category: string
  stock: string
  icon: string
  isLowStock: boolean
  isMediumStock?: boolean
}

interface TopProduct {
  rank: number
  name: string
  quantity: number
}

const inventoryItems: InventoryItem[] = [
  { id: 1, name: "Mozzarella Cheese", category: "Dairy", stock: "2 kg", icon: "🧀", isLowStock: true },
  { id: 2, name: "Craft Beer IPA", category: "Beverages", stock: "12 btls", icon: "🍺", isLowStock: false, isMediumStock: true },
  { id: 3, name: "Free Range Eggs", category: "Pantry", stock: "480 u.", icon: "🥚", isLowStock: false },
  { id: 4, name: "Sourdough Buns", category: "Bakery", stock: "120 u.", icon: "🍞", isLowStock: false },
]

const topProducts: TopProduct[] = [
  { rank: 1, name: "Classic Burger", quantity: 45 },
  { rank: 2, name: "Fries", quantity: 38 },
  { rank: 3, name: "IPA Beer", quantity: 30 },
]

export default function InventoryPage() {
  const [items] = useState<InventoryItem[]>(inventoryItems)

  return (
    <div className="p-6">
      <div className="grid grid-cols-12 gap-6">
        {/* Left Section - Inventory Alerts */}
        <div className="col-span-7">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold">Inventory Alerts</h2>
            <Button className="bg-primary hover:bg-primary/90">
              <Plus className="h-4 w-4 mr-2" />
              Add Stock
            </Button>
          </div>

          <div className="bg-card rounded-lg border">
            <table className="w-full">
              <thead>
                <tr className="border-b">
                  <th className="text-left p-4 font-medium text-muted-foreground">Item</th>
                  <th className="text-left p-4 font-medium text-muted-foreground">Category</th>
                  <th className="text-center p-4 font-medium text-muted-foreground">Stock</th>
                  <th className="text-center p-4 font-medium text-muted-foreground">Action</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} className="border-b last:border-0">
                    <td className="p-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center text-xl">
                          {item.icon}
                        </div>
                        <span className="font-medium">{item.name}</span>
                      </div>
                    </td>
                    <td className="p-4 text-muted-foreground">{item.category}</td>
                    <td className="p-4 text-center">
                      <span className={cn(
                        "px-3 py-1 rounded text-sm font-medium",
                        item.isLowStock 
                          ? "bg-red-100 text-red-600" 
                          : item.isMediumStock 
                            ? "bg-orange-100 text-orange-600"
                            : "text-foreground"
                      )}>
                        {item.isLowStock && <AlertTriangle className="h-3 w-3 inline mr-1" />}
                        {item.stock}
                      </span>
                    </td>
                    <td className="p-4 text-center">
                      <Button variant="ghost" size="icon">
                        {item.isLowStock || item.isMediumStock ? (
                          <Plus className="h-4 w-4 text-primary" />
                        ) : (
                          <Pencil className="h-4 w-4 text-muted-foreground" />
                        )}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Section - Daily Overview */}
        <div className="col-span-5 space-y-4">
          <h2 className="text-xl font-bold">Daily Overview</h2>

          {/* Today's Sales */}
          <div className="bg-primary text-primary-foreground rounded-lg p-6 relative overflow-hidden">
            <div className="absolute top-4 right-4 opacity-20">
              <TrendingUp className="h-16 w-16" />
            </div>
            <p className="text-sm text-primary-foreground/80 uppercase tracking-wide mb-1">{"TODAY'S SALES"}</p>
            <p className="text-4xl font-bold mb-2">$4,250.00</p>
            <p className="text-sm flex items-center gap-1">
              <TrendingUp className="h-4 w-4" />
              12% vs Yesterday
            </p>
          </div>

          {/* Stats Row */}
          <div className="grid grid-cols-2 gap-4">
            {/* Total Orders */}
            <div className="bg-card rounded-lg border p-4 text-center">
              <ClipboardList className="h-6 w-6 mx-auto mb-2 text-muted-foreground" />
              <p className="text-3xl font-bold">142</p>
              <p className="text-sm text-muted-foreground">Total Orders</p>
            </div>

            {/* Arqueo */}
            <div className="bg-card rounded-lg border p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium">Arqueo</span>
                <div className="w-6 h-6 bg-muted rounded flex items-center justify-center">
                  <ClipboardList className="h-4 w-4" />
                </div>
              </div>
              <div className="space-y-1 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Expected</span>
                  <span className="font-medium">$850</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Counted</span>
                  <span className="font-medium">$850</span>
                </div>
              </div>
              <div className="mt-3 bg-green-100 text-green-700 rounded px-3 py-1 text-sm font-medium flex items-center justify-center gap-1">
                <CheckCircle className="h-4 w-4" />
                Balanced
              </div>
            </div>
          </div>

          {/* Top 5 Products */}
          <div className="bg-card rounded-lg border p-4">
            <div className="flex items-center gap-2 mb-4">
              <Trophy className="h-5 w-5 text-primary" />
              <h3 className="font-bold">Top 5 Products</h3>
            </div>
            <div className="space-y-3">
              {topProducts.map((product) => (
                <div key={product.rank} className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="text-muted-foreground w-4">{product.rank}</span>
                    <span className="font-medium">{product.name}</span>
                  </div>
                  <div className="text-right">
                    <span className="font-bold text-primary">{product.quantity}</span>
                    <span className="text-muted-foreground text-sm ml-1">qty</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
