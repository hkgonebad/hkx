"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useAnalytics } from "@/hooks/useAnalytics";
import { csvCell } from "@/lib/analytics-csv";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
  Legend,
} from "recharts";
import { Download, RefreshCw } from "lucide-react";
import { CalendarIcon } from "@/components/ui/icons";
import { format } from "date-fns";
import { cn } from "@/lib/utils";

const COLORS = ["#fd4d5f", "#3b82f6", "#10b981", "#f59e0b", "#8b5cf6"];

export default function AdminAnalyticsPage() {
  const {
    events,
    summary,
    loading: analyticsLoading,
    error: analyticsError,
    eventsTruncated,
    dateRange,
    setDateRange,
    fetchAnalytics,
    getEventTimelineData,
    getEventTypesData,
    cancelAnalyticsFetch,
  } = useAnalytics(null);

  useEffect(() => {
    fetchAnalytics();
    return cancelAnalyticsFetch;
  }, [fetchAnalytics, cancelAnalyticsFetch]);

  const exportToCSV = () => {
    const headers = [
      "Event Type",
      "Session ID",
      "Device",
      "Browser",
      "OS",
      "Page URL",
      "Created At",
    ];
    const rows = events.map((e) => [
      e.eventType,
      e.sessionId,
      e.deviceType,
      e.browser,
      e.os,
      e.pageUrl,
      e.createdAt,
    ]);

    const csvContent = [
      headers.map(csvCell).join(","),
      ...rows.map((row) => row.map(csvCell).join(",")),
    ].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `analytics-${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
    window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
  };

  const eventTimelineData = getEventTimelineData();
  const eventTypesData = getEventTypesData();

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">Analytics</h2>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={fetchAnalytics}
            disabled={analyticsLoading}
          >
            <RefreshCw
              className={cn("mr-2 h-4 w-4", analyticsLoading && "animate-spin")}
            />
            Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={exportToCSV} disabled={analyticsLoading || events.length === 0}>
            <Download className="mr-2 h-4 w-4" />
            {eventsTruncated ? "Export recent 500 CSV" : "Export CSV"}
          </Button>
        </div>
      </div>

      {/* Date Range Filter */}
      <Card>
        <CardHeader>
          <CardTitle>Date Range Filter</CardTitle>
          <CardDescription>
            Filter analytics by date range (leave empty for all time)
          </CardDescription>
        </CardHeader>
        <CardContent className="flex gap-4">
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                className="w-[240px] justify-start text-left font-normal"
              >
                <CalendarIcon className="mr-2 h-4 w-4" />
                {dateRange.from ? format(dateRange.from, "PPP") : "Start date"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={dateRange.from}
                onSelect={(date) => setDateRange({ ...dateRange, from: date })}
                autoFocus
              />
            </PopoverContent>
          </Popover>

          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                className="w-60 justify-start text-left font-normal"
              >
                <CalendarIcon className="mr-2 h-4 w-4" />
                {dateRange.to ? format(dateRange.to, "PPP") : "End date"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={dateRange.to}
                onSelect={(date) => setDateRange({ ...dateRange, to: date })}
                autoFocus
              />
            </PopoverContent>
          </Popover>

          {(dateRange.from || dateRange.to) && (
            <Button
              variant="ghost"
              onClick={() => setDateRange({ from: undefined, to: undefined })}
            >
              Clear
            </Button>
          )}
        </CardContent>
      </Card>

      {analyticsLoading && (
        <p className="text-muted-foreground text-sm" role="status">
          Loading analytics for this range...
        </p>
      )}

      {/* Summary Metrics */}
      {summary && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">
                Total Events
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{summary.totalEvents}</div>
              <p className="text-muted-foreground text-xs">
                {summary.uniqueSessions} unique sessions
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Page Views</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{summary.pageViews}</div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">
                Chat Sessions
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {summary.chatSessions ?? "—"}
              </div>
              <p className="text-muted-foreground text-xs">
                {summary.messagesSent} messages sent
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">
                Experience Clicks
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {summary.experienceClicks}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* WhatsApp Scan-O Telemetry */}
      {summary && (summary.waSessions > 0 || summary.waAiVerdicts > 0) && (
        <Card>
          <CardHeader>
            <CardTitle>WhatsApp Scan-O</CardTitle>
            <CardDescription>
              Telemetry from the open-source WhatsApp security monitor
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <p className="text-muted-foreground text-sm">Sessions</p>
                <p className="text-2xl font-bold">{summary.waSessions}</p>
              </div>
              <div>
                <p className="text-muted-foreground text-sm">AI Verdicts</p>
                <p className="text-2xl font-bold">{summary.waAiVerdicts}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Charts */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Event Timeline</CardTitle>
            <CardDescription>Events over time</CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={300}>
              <LineChart data={eventTimelineData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                <YAxis />
                <Tooltip />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="count"
                  stroke="#fd4d5f"
                  name="Events"
                />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Event Types</CardTitle>
            <CardDescription>Distribution of event types</CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={350}>
              <PieChart>
                <Pie
                  data={eventTypesData}
                  cx="50%"
                  cy="45%"
                  labelLine={false}
                  label={({ percent }) =>
                    percent ? `${(percent * 100).toFixed(0)}%` : ""
                  }
                  outerRadius={90}
                  fill="#8884d8"
                  dataKey="value"
                >
                  {eventTypesData.map((entry, index) => (
                    <Cell
                      key={entry.name}
                      fill={COLORS[index % COLORS.length]}
                    />
                  ))}
                </Pie>
                <Tooltip formatter={(value, name) => [value, name]} />
                <Legend
                  verticalAlign="bottom"
                  height={36}
                  iconType="circle"
                  formatter={(value) => (
                    <span className="text-xs">{value}</span>
                  )}
                />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Device & Browser Breakdown */}
      {summary && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Device Breakdown</CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart
                  data={[
                    { name: "Desktop", value: summary.deviceBreakdown.desktop },
                    { name: "Mobile", value: summary.deviceBreakdown.mobile },
                    { name: "Tablet", value: summary.deviceBreakdown.tablet },
                    { name: "Unknown", value: summary.deviceBreakdown.unknown },
                  ]}
                >
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="name" />
                  <YAxis />
                  <Tooltip />
                  <Bar dataKey="value" fill="#fd4d5f" />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Browser Breakdown</CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart
                  data={Object.entries(summary.browserBreakdown).map(
                    ([name, value]) => ({
                      name,
                      value,
                    })
                  )}
                >
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="name" />
                  <YAxis />
                  <Tooltip />
                  <Bar dataKey="value" fill="#3b82f6" />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Recent Events Table */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Events</CardTitle>
          <CardDescription>Latest 50 analytics events</CardDescription>
        </CardHeader>
        <CardContent>
          {eventsTruncated && (
            <p className="text-muted-foreground mb-3 text-xs">
              The table shows the latest 50 events. CSV export includes the latest 500 only. Summary totals and charts cover the full selected range.
            </p>
          )}
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Event Type</TableHead>
                  <TableHead>Page</TableHead>
                  <TableHead>Device</TableHead>
                  <TableHead>Browser</TableHead>
                  <TableHead>OS</TableHead>
                  <TableHead>Timestamp</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {events.slice(0, 50).map((event) => (
                  <TableRow key={event.id}>
                    <TableCell className="font-mono text-xs">
                      {event.eventType}
                    </TableCell>
                    <TableCell
                      className="max-w-50 truncate text-xs"
                      title={event.pageUrl || undefined}
                    >
                      {(() => {
                        try {
                          return event.pageUrl ? new URL(event.pageUrl).pathname : "-";
                        } catch {
                          return event.pageUrl || "-";
                        }
                      })()}
                    </TableCell>
                    <TableCell className="text-xs">
                      {event.deviceType || "-"}
                    </TableCell>
                    <TableCell className="text-xs">
                      {event.browser || "-"}
                    </TableCell>
                    <TableCell className="text-xs">{event.os || "-"}</TableCell>
                    <TableCell className="text-xs">
                      {new Date(event.createdAt).toLocaleString()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {analyticsError && (
        <Card className="border-red-500">
          <CardContent className="pt-6">
            <p className="text-sm text-red-500">{analyticsError}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
