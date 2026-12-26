/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useState } from "react";
import { Plus, PlaneTakeoff, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { TravelRequestDataTable } from "./components/TravelRequestDataTable";
import { TravelRequestForm } from "./components/TravelRequestForm";
import { TravelRequestDetailsDialog } from "./components/TravelRequestDetailsDialog";
import { useTravelRequests } from "./hooks/useTravelRequests";
import { TravelRequest } from "./types/schema";

// Staff see and file their own travel requests here; approving is done on HR's travel request approval page.
export function TravelRequestModule() {
  const {
    data,
    coas,
    isLoading,
    refresh,
    createRequest,
    updateStatus,
  } = useTravelRequests();

  const [activeTab, setActiveTab] = useState("my_requests");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState<TravelRequest | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [showCancelled, setShowCancelled] = useState(false);

  const handleSubmit = async (formData: any) => {
    try {
      await createRequest(formData);
      setIsDialogOpen(false);
    } catch {
      // Error is handled in the hook via toast
    }
  };

  const handleView = (request: TravelRequest) => {
    setSelectedRequest(request);
    setIsDetailsOpen(true);
  };

  const filteredMyData = data.filter((r) => showCancelled || r.status !== "cancelled");

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <PlaneTakeoff className="h-6 w-6 text-primary" />
            Travel Order Requests
          </h2>
          <p className="text-muted-foreground text-sm">
            File and track your official travel orders and supporting communication letters.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => refresh()}
            disabled={isLoading}
            className="gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </Button>

          <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
            <DialogTrigger asChild>
              <Button size="sm" className="gap-1.5 shadow-sm">
                <Plus className="h-4 w-4" />
                File Travel Request
              </Button>
            </DialogTrigger>
            <DialogContent className="w-[95vw] sm:max-w-5xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>New Travel Request</DialogTitle>
                <DialogDescription>
                  Fill out the travel details and attach an official Communication Letter or Memo for approval.
                </DialogDescription>
              </DialogHeader>
              <TravelRequestForm onSubmit={handleSubmit} isLoading={isLoading} coas={coas} />
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Main Tabs Navigation */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-2">
          <TabsList className="grid w-full sm:w-auto grid-cols-1">
            <TabsTrigger value="my_requests" className="gap-2 text-xs sm:text-sm">
              <PlaneTakeoff className="h-4 w-4" />
              My Requests
              <Badge variant="secondary" className="ml-1 text-[11px] px-1.5 py-0">
                {data.length}
              </Badge>
            </TabsTrigger>
          </TabsList>

          {/* Tab Sub-actions */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowCancelled(!showCancelled)}
            className="text-xs self-end sm:self-auto"
          >
            {showCancelled ? "Hide Cancelled" : "Show Cancelled"}
          </Button>
        </div>

        {/* My Travel Requests */}
        <TabsContent value="my_requests" className="mt-4 space-y-4">
          <TravelRequestDataTable
            data={filteredMyData}
            onCancel={(id) => updateStatus(id, "cancelled")}
            onView={(req) => handleView(req)}
            isLoading={isLoading}
            isApproverTable={false}
          />
        </TabsContent>
      </Tabs>

      {/* Details Dialog */}
      <TravelRequestDetailsDialog
        request={selectedRequest}
        isOpen={isDetailsOpen}
        onOpenChange={setIsDetailsOpen}
        coas={coas}
      />
    </div>
  );
}
