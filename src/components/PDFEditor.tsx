import React, { useState, useCallback, useEffect, useRef } from 'react';
import { PDFDocument, degrees } from 'pdf-lib';
import { Document, Page, pdfjs } from 'react-pdf';
import { Upload, Trash2, Copy, Plus, Download, FilePlus, Scissors, RotateCw, X, Eye, GripVertical, Undo } from 'lucide-react';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

export default function PDFEditor() {
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [selectedPages, setSelectedPages] = useState<Set<number>>(new Set());
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [draggedPageIndex, setDraggedPageIndex] = useState<number | null>(null);
  const [dragOverPageIndex, setDragOverPageIndex] = useState<number | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [history, setHistory] = useState<Uint8Array[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const addPdfInputRef = useRef<HTMLInputElement>(null);

  const saveToHistory = useCallback((currentBytes: Uint8Array) => {
    setHistory(prev => [...prev, currentBytes].slice(-20)); // Keep last 20 states
  }, []);

  const handleUndo = useCallback(() => {
    if (history.length === 0) return;
    const previousBytes = history[history.length - 1];
    setHistory(prev => prev.slice(0, -1));
    setPdfBytes(previousBytes);
    setSelectedPages(new Set());
  }, [history]);

  useEffect(() => {
    if (pdfBytes) {
      const blob = new Blob([pdfBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      setPdfUrl(url);
      return () => URL.revokeObjectURL(url);
    } else {
      setPdfUrl(null);
      setNumPages(0);
      setSelectedPages(new Set());
    }
  }, [pdfBytes]);

  const loadPdf = async (file: File) => {
    setIsLoading(true);
    try {
      const arrayBuffer = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuffer);
      // Verify it's a valid PDF
      await PDFDocument.load(bytes);
      setPdfBytes(bytes);
    } catch (error) {
      console.error('Error loading PDF:', error);
      alert('Failed to load PDF. Please ensure it is a valid PDF file.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && file.type === 'application/pdf') {
      loadPdf(file);
    }
  };

  const handleAddPdfChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !pdfBytes) return;

    setIsLoading(true);
    try {
      const arrayBuffer = await file.arrayBuffer();
      const newPdfBytes = new Uint8Array(arrayBuffer);
      
      const currentDoc = await PDFDocument.load(pdfBytes);
      const newDoc = await PDFDocument.load(newPdfBytes);
      
      const copiedPages = await currentDoc.copyPages(newDoc, newDoc.getPageIndices());
      copiedPages.forEach((page) => currentDoc.addPage(page));
      
      const savedBytes = await currentDoc.save();
      saveToHistory(pdfBytes);
      setPdfBytes(savedBytes);
    } catch (error) {
      console.error('Error merging PDF:', error);
      alert('Failed to merge PDF.');
    } finally {
      setIsLoading(false);
      if (addPdfInputRef.current) addPdfInputRef.current.value = '';
    }
  };

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type === 'application/pdf') {
      loadPdf(file);
    }
  }, []);

  const handleDragStart = (e: React.DragEvent, index: number) => {
    setDraggedPageIndex(index);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (draggedPageIndex !== null && draggedPageIndex !== index) {
      setDragOverPageIndex(index);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOverPageIndex(null);
  };

  const handleDropPage = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedPageIndex !== null && draggedPageIndex !== index) {
      reorderPages(draggedPageIndex, index);
    } else {
      setDraggedPageIndex(null);
      setDragOverPageIndex(null);
    }
  };

  const handleDragEnd = () => {
    setDraggedPageIndex(null);
    setDragOverPageIndex(null);
  };

  const reorderPages = async (fromIndex: number, toIndex: number) => {
    if (!pdfBytes || fromIndex === toIndex) return;
    setIsLoading(true);
    try {
      const doc = await PDFDocument.load(pdfBytes);
      const newDoc = await PDFDocument.create();
      const pageCount = doc.getPageCount();
      const indices = Array.from({ length: pageCount }, (_, i) => i);
      const [moved] = indices.splice(fromIndex, 1);
      indices.splice(toIndex, 0, moved);

      const copiedPages = await newDoc.copyPages(doc, indices);
      copiedPages.forEach(p => newDoc.addPage(p));

      const savedBytes = await newDoc.save();
      saveToHistory(pdfBytes);
      setPdfBytes(savedBytes);

      // Update selection
      const newSelection = new Set<number>();
      selectedPages.forEach(p => {
        let newP = p;
        if (p === fromIndex) newP = toIndex;
        else if (fromIndex < toIndex && p > fromIndex && p <= toIndex) newP = p - 1;
        else if (fromIndex > toIndex && p < fromIndex && p >= toIndex) newP = p + 1;
        newSelection.add(newP);
      });
      setSelectedPages(newSelection);
    } catch (error) {
      console.error('Error reordering pages:', error);
    } finally {
      setIsLoading(false);
      setDraggedPageIndex(null);
      setDragOverPageIndex(null);
    }
  };

  const togglePageSelection = (pageIndex: number) => {
    const newSelection = new Set(selectedPages);
    if (newSelection.has(pageIndex)) {
      newSelection.delete(pageIndex);
    } else {
      newSelection.add(pageIndex);
    }
    setSelectedPages(newSelection);
  };

  const removePage = async (pageIndex: number) => {
    if (!pdfBytes) return;
    setIsLoading(true);
    try {
      const doc = await PDFDocument.load(pdfBytes);
      doc.removePage(pageIndex);
      const savedBytes = await doc.save();
      saveToHistory(pdfBytes);
      setPdfBytes(savedBytes);
      
      // Update selection
      const newSelection = new Set<number>();
      selectedPages.forEach(p => {
        if (p < pageIndex) newSelection.add(p);
        if (p > pageIndex) newSelection.add(p - 1);
      });
      setSelectedPages(newSelection);
    } catch (error) {
      console.error('Error removing page:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const duplicatePage = async (pageIndex: number) => {
    if (!pdfBytes) return;
    setIsLoading(true);
    try {
      const doc = await PDFDocument.load(pdfBytes);
      const [copiedPage] = await doc.copyPages(doc, [pageIndex]);
      doc.insertPage(pageIndex + 1, copiedPage);
      const savedBytes = await doc.save();
      saveToHistory(pdfBytes);
      setPdfBytes(savedBytes);
      
      // Update selection
      const newSelection = new Set<number>();
      selectedPages.forEach(p => {
        if (p <= pageIndex) newSelection.add(p);
        if (p > pageIndex) newSelection.add(p + 1);
      });
      setSelectedPages(newSelection);
    } catch (error) {
      console.error('Error duplicating page:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const insertBlankPage = async (afterPageIndex: number) => {
    if (!pdfBytes) return;
    setIsLoading(true);
    try {
      const doc = await PDFDocument.load(pdfBytes);
      // Get dimensions of the previous page if possible
      let width = 595.28; // A4 width
      let height = 841.89; // A4 height
      if (afterPageIndex >= 0 && afterPageIndex < doc.getPageCount()) {
        const prevPage = doc.getPage(afterPageIndex);
        const { width: w, height: h } = prevPage.getSize();
        width = w;
        height = h;
      }
      doc.insertPage(afterPageIndex + 1, [width, height]);
      const savedBytes = await doc.save();
      saveToHistory(pdfBytes);
      setPdfBytes(savedBytes);
      
      // Update selection
      const newSelection = new Set<number>();
      selectedPages.forEach(p => {
        if (p <= afterPageIndex) newSelection.add(p);
        if (p > afterPageIndex) newSelection.add(p + 1);
      });
      setSelectedPages(newSelection);
    } catch (error) {
      console.error('Error inserting blank page:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const removeSelectedPages = async () => {
    if (!pdfBytes || selectedPages.size === 0) return;
    setIsLoading(true);
    try {
      const doc = await PDFDocument.load(pdfBytes);
      // Remove in reverse order to not mess up indices
      const sortedIndices = (Array.from(selectedPages) as number[]).sort((a: number, b: number) => b - a);
      sortedIndices.forEach((index: number) => {
        doc.removePage(index);
      });
      const savedBytes = await doc.save();
      saveToHistory(pdfBytes);
      setPdfBytes(savedBytes);
      setSelectedPages(new Set());
    } catch (error) {
      console.error('Error removing selected pages:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const extractSelectedPages = async () => {
    if (!pdfBytes || selectedPages.size === 0) return;
    setIsLoading(true);
    try {
      const currentDoc = await PDFDocument.load(pdfBytes);
      const newDoc = await PDFDocument.create();
      const sortedIndices = (Array.from(selectedPages) as number[]).sort((a: number, b: number) => a - b);
      const copiedPages = await newDoc.copyPages(currentDoc, sortedIndices);
      copiedPages.forEach(page => newDoc.addPage(page));
      
      const newBytes = await newDoc.save();
      downloadBytes(newBytes, 'extracted_pages.pdf');
    } catch (error) {
      console.error('Error extracting pages:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const downloadCurrentPdf = () => {
    if (pdfBytes) {
      downloadBytes(pdfBytes, 'modified_document.pdf');
    }
  };

  const downloadBytes = (bytes: Uint8Array, filename: string) => {
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const rotatePage = async (pageIndex: number) => {
    if (!pdfBytes) return;
    setIsLoading(true);
    try {
      const doc = await PDFDocument.load(pdfBytes);
      const page = doc.getPage(pageIndex);
      const currentRotation = page.getRotation().angle;
      page.setRotation(degrees(currentRotation + 90));
      const savedBytes = await doc.save();
      saveToHistory(pdfBytes);
      setPdfBytes(savedBytes);
    } catch (error) {
      console.error('Error rotating page:', error);
    } finally {
      setIsLoading(false);
    }
  };

  if (!pdfUrl) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[calc(100vh-4rem)] p-4 sm:p-8">
        <div
          className={cn(
            "w-full max-w-2xl p-8 sm:p-12 border-2 border-dashed rounded-2xl transition-colors duration-200 ease-in-out flex flex-col items-center justify-center text-center cursor-pointer",
            isDragging ? "border-blue-500 bg-blue-50" : "border-gray-300 hover:border-gray-400 bg-gray-50 hover:bg-gray-100"
          )}
          onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload className="w-12 h-12 sm:w-16 sm:h-16 text-gray-400 mb-4" />
          <h3 className="text-lg sm:text-xl font-semibold text-gray-900 mb-2">Upload a PDF</h3>
          <p className="text-sm sm:text-base text-gray-500 mb-6">Drag and drop your PDF here, or click to browse</p>
          <button className="px-5 py-2 sm:px-6 sm:py-2.5 bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700 transition-colors text-sm sm:text-base">
            Select File
          </button>
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept="application/pdf"
            className="hidden"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-[calc(100vh-4rem)]">
      {/* Toolbar */}
      <div className="flex-none bg-white border-b border-gray-200 px-3 py-2 sm:px-6 sm:py-4 flex items-center justify-between gap-2 sticky top-0 z-10 overflow-x-auto">
        <div className="flex items-center gap-1 sm:gap-3 flex-shrink-0">
          <button
            onClick={() => setPdfBytes(null)}
            className="p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
            title="Close PDF"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="h-6 w-px bg-gray-300 mx-0.5 sm:mx-1" />
          <button
            onClick={handleUndo}
            disabled={history.length === 0}
            className={cn(
              "flex items-center gap-1.5 px-2 py-2 sm:px-3 text-sm font-medium rounded-lg transition-colors",
              history.length === 0 ? "text-gray-400 cursor-not-allowed" : "text-gray-700 hover:bg-gray-100"
            )}
            title="Undo last action"
          >
            <Undo className="w-4 h-4" />
            <span className="hidden sm:inline">Undo</span>
          </button>
          <div className="h-6 w-px bg-gray-300 mx-0.5 sm:mx-1" />
          <button
            onClick={() => addPdfInputRef.current?.click()}
            className="flex items-center gap-1.5 px-2 py-2 sm:px-3 text-sm font-medium text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <FilePlus className="w-4 h-4" />
            <span className="hidden sm:inline">Add PDF</span>
          </button>
          <input
            type="file"
            ref={addPdfInputRef}
            onChange={handleAddPdfChange}
            accept="application/pdf"
            className="hidden"
          />
          <button
            onClick={() => insertBlankPage(-1)}
            className="flex items-center gap-1.5 px-2 py-2 sm:px-3 text-sm font-medium text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">Blank Page</span>
          </button>
        </div>

        <div className="flex items-center gap-1 sm:gap-3 flex-shrink-0">
          {selectedPages.size > 0 && (
            <>
              <span className="text-xs sm:text-sm text-gray-500 font-medium px-1 sm:px-2 whitespace-nowrap">
                {selectedPages.size} <span className="hidden sm:inline">selected</span>
              </span>
              <button
                onClick={extractSelectedPages}
                className="flex items-center gap-1.5 px-2 py-2 sm:px-3 text-sm font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
              >
                <Scissors className="w-4 h-4" />
                <span className="hidden sm:inline">Extract</span>
              </button>
              <button
                onClick={removeSelectedPages}
                className="flex items-center gap-1.5 px-2 py-2 sm:px-3 text-sm font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                <span className="hidden sm:inline">Delete</span>
              </button>
              <div className="h-6 w-px bg-gray-300 mx-0.5 sm:mx-1" />
            </>
          )}
          <button
            onClick={() => setShowPreview(true)}
            className="flex items-center gap-1.5 px-2 py-2 sm:px-4 text-sm font-medium text-gray-700 bg-white border border-gray-300 hover:bg-gray-50 rounded-lg transition-colors shadow-sm"
          >
            <Eye className="w-4 h-4" />
            <span className="hidden sm:inline">Preview</span>
          </button>
          <button
            onClick={downloadCurrentPdf}
            className="flex items-center gap-1.5 px-2 py-2 sm:px-4 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-sm"
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">Download PDF</span>
          </button>
        </div>
      </div>

      {/* Workspace */}
      <div className="flex-1 overflow-auto bg-gray-100 p-3 sm:p-5 md:p-8">
        {isLoading && (
          <div className="fixed inset-0 bg-white/50 backdrop-blur-sm z-50 flex items-center justify-center">
            <div className="animate-spin rounded-full h-12 w-12 border-4 border-blue-600 border-t-transparent"></div>
          </div>
        )}
        
        <Document
          file={pdfUrl}
          onLoadSuccess={({ numPages }) => setNumPages(numPages)}
          className="max-w-7xl mx-auto"
          loading={
            <div className="flex justify-center py-12">
              <div className="animate-spin rounded-full h-8 w-8 border-4 border-blue-600 border-t-transparent"></div>
            </div>
          }
        >
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-5 md:gap-6">
            {Array.from(new Array(numPages), (el, index) => (
              <div
                key={`page_${index}_${pdfBytes?.length}`} // Force re-render when pdf changes
                draggable
                onDragStart={(e) => handleDragStart(e, index)}
                onDragOver={(e) => handleDragOver(e, index)}
                onDragLeave={handleDragLeave}
                onDrop={(e) => handleDropPage(e, index)}
                onDragEnd={handleDragEnd}
                className={cn(
                  "relative group flex flex-col items-center bg-white rounded-xl p-3 shadow-sm transition-all duration-200 cursor-grab active:cursor-grabbing",
                  selectedPages.has(index) ? "ring-2 ring-blue-500 shadow-md" : "hover:shadow-md",
                  draggedPageIndex === index ? "opacity-50 scale-95" : ""
                )}
              >
                {/* Drag Indicator */}
                {dragOverPageIndex === index && (
                  <div className={cn(
                    "absolute top-0 bottom-0 w-1.5 bg-blue-500 rounded-full z-20 transition-all",
                    draggedPageIndex !== null && draggedPageIndex < index ? "-right-3" : "-left-3"
                  )} />
                )}
                <div 
                  className="relative w-full cursor-pointer overflow-hidden rounded border border-gray-200 bg-gray-50"
                  onClick={() => togglePageSelection(index)}
                >
                  <Page
                    pageNumber={index + 1}
                    width={160}
                    renderTextLayer={false}
                    renderAnnotationLayer={false}
                    className="mx-auto"
                  />
                  
                  {/* Selection Checkbox */}
                  <div className={cn(
                    "absolute top-2 left-2 w-5 h-5 rounded border flex items-center justify-center transition-colors",
                    selectedPages.has(index) 
                      ? "bg-blue-500 border-blue-500 text-white" 
                      : "bg-white border-gray-300 opacity-0 group-hover:opacity-100"
                  )}>
                    {selectedPages.has(index) && <svg viewBox="0 0 24 24" fill="none" className="w-3.5 h-3.5" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12"></polyline></svg>}
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between w-full px-1">
                  <span className="text-xs font-medium text-gray-500">Page {index + 1}</span>
                  
                  {/* Page Actions */}
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={(e) => { e.stopPropagation(); rotatePage(index); }}
                      className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors"
                      title="Rotate 90°"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); duplicatePage(index); }}
                      className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md transition-colors"
                      title="Duplicate"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); removePage(index); }}
                      className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                      title="Delete"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                
                {/* Insert Page Button (Between pages) */}
                <button
                  onClick={(e) => { e.stopPropagation(); insertBlankPage(index); }}
                  className="absolute -right-4 top-1/2 -translate-y-1/2 z-10 p-1 bg-white border border-gray-200 text-gray-400 hover:text-blue-600 hover:border-blue-300 hover:bg-blue-50 rounded-full opacity-0 group-hover:opacity-100 transition-all shadow-sm translate-x-2 group-hover:translate-x-0"
                  title="Insert blank page after"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </Document>
      </div>

      {/* Preview Modal */}
      {showPreview && pdfUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 md:p-8">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-6xl h-full flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gray-50">
              <h3 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                <Eye className="w-5 h-5 text-gray-500" />
                PDF Preview
              </h3>
              <div className="flex items-center gap-3">
                <button
                  onClick={downloadCurrentPdf}
                  className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-sm"
                >
                  <Download className="w-4 h-4" />
                  Download
                </button>
                <button
                  onClick={() => setShowPreview(false)}
                  className="p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-200 rounded-lg transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-gray-500 overflow-auto p-4 md:p-8 flex flex-col items-center">
              <Document
                file={pdfUrl}
                className="flex flex-col items-center gap-6"
                loading={
                  <div className="flex justify-center py-12">
                    <div className="animate-spin rounded-full h-8 w-8 border-4 border-white border-t-transparent"></div>
                  </div>
                }
              >
                {Array.from(new Array(numPages), (el, index) => (
                  <div key={`preview_page_${index}`} className="bg-white shadow-xl w-full max-w-3xl">
                    <Page
                      pageNumber={index + 1}
                      width={Math.min(800, typeof window !== 'undefined' ? window.innerWidth - 64 : 800)}
                      renderTextLayer={false}
                      renderAnnotationLayer={false}
                    />
                  </div>
                ))}
              </Document>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
