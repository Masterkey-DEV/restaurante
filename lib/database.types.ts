export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export interface Database {
  public: {
    Tables: {
      categories: {
        Row: {
          id: string;
          name: string;
          slug: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          slug?: string;
          created_at?: string;
        };
      };
      products: {
        Row: {
          id: string;
          name: string;
          price: number;
          category_id: string;
          image: string | null;
          active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          price: number;
          category_id: string;
          image?: string | null;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          price?: number;
          category_id?: string;
          image?: string | null;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
      };
      zones: {
        Row: {
          id: string;
          name: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          created_at?: string;
        };
      };
      tables: {
        Row: {
          id: string;
          number: number;
          capacity: number;
          zone_id: string;
          status: string;
          current_waiter: string | null;
          session_started_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          number: number;
          capacity: number;
          zone_id: string;
          status?: string;
          current_waiter?: string | null;
          session_started_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          number?: number;
          capacity?: number;
          zone_id?: string;
          status?: string;
          current_waiter?: string | null;
          session_started_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
      };
      staff: {
        Row: {
          id: string;
          name: string;
          code: string;
          role: string;
          active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          code: string;
          role?: string;
          active?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          code?: string;
          role?: string;
          active?: boolean;
          created_at?: string;
        };
      };
      orders: {
        Row: {
          id: string;
          order_number: string;
          table_id: string | null;
          type: string;
          waiter_id: string | null;
          waiter_name: string | null;
          status: string;
          subtotal: number;
          iva: number;
          total: number;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          order_number: string;
          table_id?: string | null;
          type?: string;
          waiter_id?: string | null;
          waiter_name?: string | null;
          status?: string;
          subtotal?: number;
          iva?: number;
          total?: number;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          order_number?: string;
          table_id?: string | null;
          type?: string;
          waiter_id?: string | null;
          waiter_name?: string | null;
          status?: string;
          subtotal?: number;
          iva?: number;
          total?: number;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
      };
      order_items: {
        Row: {
          id: string;
          order_id: string;
          product_id: string;
          product_name: string;
          quantity: number;
          unit_price: number;
          notes: string | null;
          completed: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          order_id: string;
          product_id: string;
          product_name: string;
          quantity: number;
          unit_price: number;
          notes?: string | null;
          completed?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          order_id?: string;
          product_id?: string;
          product_name?: string;
          quantity?: number;
          unit_price?: number;
          notes?: string | null;
          completed?: boolean;
          created_at?: string;
        };
      };
      payments: {
        Row: {
          id: string;
          order_id: string;
          amount: number;
          method: string;
          electronic_invoice: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          order_id: string;
          amount: number;
          method?: string;
          electronic_invoice?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          order_id?: string;
          amount?: number;
          method?: string;
          electronic_invoice?: boolean;
          created_at?: string;
        };
      };
      inventory_items: {
        Row: {
          id: string;
          name: string;
          category: string;
          stock: number;
          unit: string;
          low_stock_threshold: number;
          medium_stock_threshold: number;
          icon: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          category: string;
          stock?: number;
          unit?: string;
          low_stock_threshold?: number;
          medium_stock_threshold?: number;
          icon?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          category?: string;
          stock?: number;
          unit?: string;
          low_stock_threshold?: number;
          medium_stock_threshold?: number;
          icon?: string;
          created_at?: string;
          updated_at?: string;
        };
      };
      inventory_transactions: {
        Row: {
          id: string;
          item_id: string;
          type: string;
          quantity: number;
          description: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          item_id: string;
          type: string;
          quantity: number;
          description?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          item_id?: string;
          type?: string;
          quantity?: number;
          description?: string | null;
          created_at?: string;
        };
      };
      cash_drawer: {
        Row: {
          id: string;
          date: string;
          expected_amount: number;
          counted_amount: number;
          opened_at: string | null;
          closed_at: string | null;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          date?: string;
          expected_amount?: number;
          counted_amount?: number;
          opened_at?: string | null;
          closed_at?: string | null;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          date?: string;
          expected_amount?: number;
          counted_amount?: number;
          opened_at?: string | null;
          closed_at?: string | null;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
      };
      daily_reports: {
        Row: {
          id: string;
          date: string;
          total_sales: number;
          total_orders: number;
          total_customers: number;
          avg_time_minutes: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          date?: string;
          total_sales?: number;
          total_orders?: number;
          total_customers?: number;
          avg_time_minutes?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          date?: string;
          total_sales?: number;
          total_orders?: number;
          total_customers?: number;
          avg_time_minutes?: number;
          created_at?: string;
          updated_at?: string;
        };
      };
    };
    Enums: {
      order_type: "mesa" | "para_llevar";
      order_status: "pendiente" | "preparacion" | "listo" | "pagado" | "cancelado";
      payment_method: "efectivo" | "tarjeta" | "transferencia" | "otro";
      transaction_type: "entrada" | "salida" | "ajuste";
    };
  };
}
