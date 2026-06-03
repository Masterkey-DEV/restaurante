"use client";

import { useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Search, Minus, Plus, Save, CreditCard } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import Image from "next/image";

interface Producto {
  id: number;
  name: string;
  price: number;
  category: string;
  image?: string;
}

interface ItemOrden {
  product: Producto;
  quantity: number;
  notes?: string;
}

const categories = [
  "Todos",
  "Entradas",
  "Platos Fuertes",
  "Bebidas",
  "Postres",
];

const products: Producto[] = [
  {
    id: 1,
    name: "Ensalada de la Casa",
    price: 12.0,
    category: "Entradas",
    image:
      "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=300&h=200&fit=crop",
  },
  {
    id: 2,
    name: "Pizza Margarita",
    price: 18.5,
    category: "Platos Fuertes",
    image:
      "https://images.unsplash.com/photo-1574071318508-1cdbab80d002?w=300&h=200&fit=crop",
  },
  {
    id: 3,
    name: "Mojito Clásico",
    price: 8.0,
    category: "Bebidas",
    image:
      "https://images.unsplash.com/photo-1551538827-9c037cb4f32a?w=300&h=200&fit=crop",
  },
  {
    id: 4,
    name: "Hamburguesa Doble",
    price: 15.0,
    category: "Platos Fuertes",
    image: "",
  },
  {
    id: 5,
    name: "Tacos al Pastor",
    price: 10.0,
    category: "Platos Fuertes",
    image:
      "https://images.unsplash.com/photo-1565299585323-38d6b0865b47?w=300&h=200&fit=crop",
  },
  {
    id: 6,
    name: "Guacamole",
    price: 7.0,
    category: "Entradas",
    image:
      "https://images.unsplash.com/photo-1600891964092-4316c288032e?w=300&h=200&fit=crop",
  },
  {
    id: 7,
    name: "Cerveza Artesanal",
    price: 6.0,
    category: "Bebidas",
    image:
      "https://images.unsplash.com/photo-1535958636474-b021ee887b13?w=300&h=200&fit=crop",
  },
  {
    id: 8,
    name: "Tiramisú",
    price: 9.0,
    category: "Postres",
    image:
      "https://images.unsplash.com/photo-1571877227200-a0d98ea607e9?w=300&h=200&fit=crop",
  },
];

function SalesContent() {
  const searchParams = useSearchParams();
  const tableNumber = searchParams.get("table") || "4";

  const [selectedCategory, setSelectedCategory] = useState("Todos");
  const [searchQuery, setSearchQuery] = useState("");
  const [orderItems, setOrderItems] = useState<ItemOrden[]>([
    { product: products[1], quantity: 1, notes: "Sin cebolla" },
    { product: products[2], quantity: 2 },
  ]);
  const [electronicInvoice, setElectronicInvoice] = useState(false);

  const filteredProducts = products.filter((product) => {
    const matchesCategory =
      selectedCategory === "Todos" || product.category === selectedCategory;
    const matchesSearch = product.name
      .toLowerCase()
      .includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const addToOrder = (product: Producto) => {
    const existingItem = orderItems.find(
      (item) => item.product.id === product.id,
    );
    if (existingItem) {
      setOrderItems(
        orderItems.map((item) =>
          item.product.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item,
        ),
      );
    } else {
      setOrderItems([...orderItems, { product, quantity: 1 }]);
    }
  };

  const updateQuantity = (productId: number, delta: number) => {
    setOrderItems(
      orderItems
        .map((item) =>
          item.product.id === productId
            ? { ...item, quantity: Math.max(0, item.quantity + delta) }
            : item,
        )
        .filter((item) => item.quantity > 0),
    );
  };

  const subtotal = orderItems.reduce(
    (sum, item) => sum + item.product.price * item.quantity,
    0,
  );
  const iva = subtotal * 0.12;
  const total = subtotal + iva;

  return (
    <div className="flex h-[calc(100vh-4rem)]">
      {/* Contenido Principal - Cuadrícula de Productos */}
      <div className="flex-1 p-6 overflow-auto">
        {/* Búsqueda */}
        <div className="relative mb-6">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Buscar plato, bebida..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 bg-card"
          />
        </div>

        {/* Pestañas de Categoría */}
        <div className="flex gap-2 mb-6">
          {categories.map((category) => (
            <button
              key={category}
              onClick={() => setSelectedCategory(category)}
              className={cn(
                "px-4 py-2 rounded-full text-sm font-medium transition-colors",
                selectedCategory === category
                  ? "bg-primary text-primary-foreground"
                  : "bg-card text-foreground border border-border hover:bg-accent",
              )}
            >
              {category}
            </button>
          ))}
        </div>

        {/* Cuadrícula de Productos */}
        <div className="grid grid-cols-4 gap-4">
          {filteredProducts.map((product) => (
            <div
              key={product.id}
              className="bg-card rounded-lg overflow-hidden border border-border"
            >
              <div className="h-32 bg-muted relative">
                {product.image ? (
                  <Image
                    src={product.image}
                    alt={product.name}
                    fill
                    className="object-cover"
                    crossOrigin="anonymous"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                    <svg
                      className="h-12 w-12"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={1}
                        d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                      />
                    </svg>
                  </div>
                )}
              </div>
              <div className="p-3">
                <h3 className="font-medium text-sm mb-1">{product.name}</h3>
                <div className="flex items-center justify-between">
                  <span className="text-primary font-bold">
                    ${product.price.toFixed(2)}
                  </span>
                  <Button
                    size="icon"
                    className="h-8 w-8 rounded-full bg-primary hover:bg-primary/90"
                    onClick={() => addToOrder(product)}
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Barra Lateral Derecha - Orden */}
      <div className="w-80 border-l border-border bg-card flex flex-col">
        {/* Encabezado de Orden */}
        <div className="p-4 border-b border-border">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">Orden Actual</h2>
            <span className="bg-primary text-primary-foreground px-3 py-1 rounded text-sm font-medium">
              Mesa {tableNumber}
            </span>
          </div>
        </div>

        {/* Artículos de la Orden */}
        <div className="flex-1 overflow-auto p-4">
          {orderItems.length === 0 ? (
            <div className="text-center text-muted-foreground py-8">
              No hay productos en la orden
            </div>
          ) : (
            <div className="space-y-4">
              {orderItems.map((item) => (
                <div
                  key={item.product.id}
                  className="flex items-start justify-between"
                >
                  <div className="flex-1">
                    <h4 className="font-medium text-sm">{item.product.name}</h4>
                    {item.notes && (
                      <p className="text-xs text-muted-foreground">
                        {item.notes}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="flex items-center border rounded">
                      <button
                        onClick={() => updateQuantity(item.product.id, -1)}
                        className="p-1 hover:bg-muted"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="px-2 text-sm">{item.quantity}</span>
                      <button
                        onClick={() => updateQuantity(item.product.id, 1)}
                        className="p-1 hover:bg-muted"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <span className="text-sm font-medium w-16 text-right">
                      ${(item.product.price * item.quantity).toFixed(2)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Resumen de la Orden */}
        <div className="border-t border-border p-4 space-y-3">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Subtotal</span>
            <span>${subtotal.toFixed(2)}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">IVA (12%)</span>
            <span>${iva.toFixed(2)}</span>
          </div>
          <div className="flex justify-between font-bold text-lg">
            <span>Total</span>
            <span>${total.toFixed(2)}</span>
          </div>

          <div className="flex items-center justify-between py-2">
            <span className="text-sm">Factura Electrónica</span>
            <Switch
              checked={electronicInvoice}
              onCheckedChange={setElectronicInvoice}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" className="flex items-center gap-2">
              <Save className="h-4 w-4" />
              Guardar
            </Button>
            <Button className="flex items-center gap-2 bg-primary hover:bg-primary/90">
              <CreditCard className="h-4 w-4" />
              Pagar
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SalesPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-[calc(100vh-4rem)] items-center justify-center">
          Cargando...
        </div>
      }
    >
      <SalesContent />
    </Suspense>
  );
}
