import { useState, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Camera, Upload, X, Loader2, AlertTriangle } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useEnhancedAchievements } from '@/hooks/useEnhancedAchievements';
import { toast } from 'sonner';
import { sanitizeInput } from '@/utils/inputSanitization';
import { useResponsive } from '@/hooks/useResponsive';

/**
 * PhotoUpload Component
 * 
 * Security & Privacy Implementation:
 * - Personal photos: Stored with encryption at rest (AES-256 via Supabase Storage)
 * - Storage path includes user ID for namespace isolation
 * - RLS policies enforce privacy levels at database and storage levels
 * - Personal photos: Only user can access (enforced via RLS)
 * - Project Partner photos: User + admins (for QC/troubleshooting)
 * - Public photos: All authenticated users (for community sharing)
 * - File size limited to 5MB
 * - Only image formats allowed (JPEG, PNG, WEBP, GIF)
 */

interface StepOption {
  id: string;
  step: string;
  phaseName?: string;
  operationName?: string;
}

interface PhotoUploadProps {
  projectRunId: string;
  projectId: string | null;
  stepId?: string;
  stepName?: string;
  phaseId?: string;
  phaseName?: string;
  operationId?: string;
  operationName?: string;
  availableSteps?: StepOption[];
  showButton?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onPhotoUploaded?: () => void;
}

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB in bytes

export function PhotoUpload({
  projectRunId,
  projectId: _projectId,
  stepId: initialStepId = '', 
  stepName: initialStepName = '',
  phaseId: initialPhaseId,
  phaseName: initialPhaseName,
  operationId: initialOperationId,
  operationName: initialOperationName,
  availableSteps = [],
  showButton = true,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  onPhotoUploaded 
}: PhotoUploadProps) {
  const { user } = useAuth();
  const { checkMilestoneUnlocks } = useEnhancedAchievements(user?.id);
  const { isMobile } = useResponsive();
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpen = controlledOnOpenChange || setInternalOpen;
  const [uploading, setUploading] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [photoName, setPhotoName] = useState('');
  const [caption, setCaption] = useState('');
  const [privacyLevel, setPrivacyLevel] = useState<'personal' | 'public'>('personal');
  const [photoRole, setPhotoRole] = useState<'progress' | 'before' | 'after'>('progress');
  const [selectedStepId, setSelectedStepId] = useState<string>(initialStepId || '');
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  // Get selected step details
  const selectedStep = availableSteps.find(s => s.id === selectedStepId);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Check file size
    if (file.size > MAX_FILE_SIZE) {
      toast.error('File size exceeds 5MB limit');
      return;
    }

    // Check file type
    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowedTypes.includes(file.type)) {
      toast.error('Invalid file type. Please upload JPG, PNG, WEBP, or GIF images.');
      return;
    }

    setSelectedFile(file);
    
    // Set photo name to filename without extension
    const fileNameWithoutExt = file.name.replace(/\.[^/.]+$/, '');
    setPhotoName(fileNameWithoutExt);
    
    // Create preview
    const reader = new FileReader();
    reader.onload = (e) => {
      setPreviewUrl(e.target?.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleUpload = async () => {
    if (!selectedFile || !user) return;

    setUploading(true);
    try {
      // SECURITY: Validate file extension against allowed types
      const fileExt = selectedFile.name.split('.').pop()?.toLowerCase();
      const allowedExtensions = ['jpg', 'jpeg', 'png', 'webp', 'gif'];
      if (!fileExt || !allowedExtensions.includes(fileExt)) {
        toast.error('Invalid file type. Only image files are allowed.');
        setUploading(false);
        return;
      }

      // SECURITY: Sanitize filename to prevent path traversal attacks
      const sanitizedOriginalName = sanitizeInput(selectedFile.name.replace(/[^a-zA-Z0-9._-]/g, '_'));
      
      // Generate unique filename with sanitized extension
      const fileName = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}.${fileExt}`;
      
      // SECURITY: Validate path components to prevent directory traversal
      const sanitizedUserId = user.id.replace(/[^a-zA-Z0-9-]/g, '');
      const sanitizedProjectRunId = projectRunId.replace(/[^a-zA-Z0-9-]/g, '');
      const filePath = `${sanitizedUserId}/${sanitizedProjectRunId}/${fileName}`;

      // Upload to Supabase Storage
      const { data: uploadData, error: uploadError } = await supabase.storage
        .from('project-photos')
        .upload(filePath, selectedFile, {
          cacheControl: '3600',
          upsert: false
        });

      if (uploadError) throw uploadError;

      // SECURITY: Sanitize all user inputs before database insertion
      const sanitizedCaption = caption ? sanitizeInput(caption.trim()) : null;
      const sanitizedPhotoName = photoName ? sanitizeInput(photoName.trim()) : null;
      
      // Use selected step or fall back to initial values, or use "-" if blank
      const finalStepId = selectedStepId || initialStepId || '-';
      const finalStepName = selectedStep?.step || initialStepName || '-';
      const finalPhaseName = selectedStep?.phaseName || initialPhaseName || null;
      const finalOperationName = selectedStep?.operationName || initialOperationName || null;
      
      const sanitizedStepName = finalStepId === '-' ? '-' : sanitizeInput(finalStepName);
      const sanitizedPhaseName = finalPhaseName ? sanitizeInput(finalPhaseName) : null;
      const sanitizedOperationName = finalOperationName ? sanitizeInput(finalOperationName) : null;

      // project_run_photos.photo_url stores the storage object path (same bucket) for signed URLs
      const { error: dbError } = await supabase.from('project_run_photos').insert({
        user_id: user.id,
        project_run_id: projectRunId,
        photo_url: filePath,
        caption: sanitizedCaption,
        phase_name: sanitizedPhaseName,
        operation_name: sanitizedOperationName,
        step_title: sanitizedStepName,
        photo_type: privacyLevel,
        photo_role: photoRole,
      });

      if (dbError) throw dbError;

            void checkMilestoneUnlocks();

      // Reset form
      setSelectedFile(null);
      setPreviewUrl(null);
      setPhotoName('');
      setCaption('');
      setPrivacyLevel('personal');
      setPhotoRole('progress');
      setSelectedStepId(initialStepId || '');
      setOpen(false);
      
      if (onPhotoUploaded) {
        onPhotoUploaded();
      }
    } catch (error) {
      console.error('Error uploading photo:', error);
      toast.error('Failed to upload photo');
    } finally {
      setUploading(false);
    }
  };

  const handleCancel = () => {
    setSelectedFile(null);
    setPreviewUrl(null);
    setPhotoName('');
    setCaption('');
    setPrivacyLevel('personal');
    setPhotoRole('progress');
    setSelectedStepId(initialStepId || '');
    setOpen(false);
  };

  return (
    <>
      {showButton && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => setOpen(true)}
          className="gap-2"
        >
          <Camera className="w-4 h-4" />
          Add Photo
        </Button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[560px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Upload Project Photos</DialogTitle>
            {initialStepName ? (
              <DialogDescription>
                {`Add a photo for: ${initialStepName}`}
              </DialogDescription>
            ) : null}
          </DialogHeader>

          <div className="space-y-4">
            {/* Step Selection - Only show if availableSteps provided */}
            {availableSteps.length > 0 && (
              <div>
                <Label htmlFor="step-select">Tag to Step (Optional)</Label>
                <Select value={selectedStepId || 'none'} onValueChange={(value) => setSelectedStepId(value === 'none' ? '' : value)}>
                  <SelectTrigger id="step-select">
                    <SelectValue placeholder="No step tag" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No step tag</SelectItem>
                    {availableSteps.map((step) => {
                      const displayName = [step.phaseName, step.operationName, step.step]
                        .filter(Boolean)
                        .join(' > ');
                      return (
                        <SelectItem key={step.id} value={step.id}>
                          {displayName}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>
            )}
            {/* File Upload Area */}
            <div>
              <div>
                {previewUrl ? (
                  <div className="relative">
                    <img 
                      src={previewUrl} 
                      alt="Preview" 
                      className="w-full h-48 object-cover rounded-lg border"
                    />
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => {
                        setSelectedFile(null);
                        setPreviewUrl(null);
                        setPhotoName('');
                      }}
                      className="absolute top-2 right-2"
                    >
                      <X className="w-4 h-4" />
                    </Button>
                    <div className="mt-2 text-xs text-muted-foreground">
                      {selectedFile?.name} ({(selectedFile!.size / 1024 / 1024).toFixed(2)} MB)
                    </div>
                  </div>
                ) : (
                  <div className="border-2 border-dashed rounded-lg p-8 text-center">
                    <Upload className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/jpg,image/png,image/webp,image/gif"
                      capture={isMobile ? 'environment' : undefined}
                      onChange={handleFileSelect}
                      className="hidden"
                    />
                    <Button
                      variant="outline"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload className="w-4 h-4 mr-2" />
                      Select Photo
                    </Button>
                    <p className="text-xs text-muted-foreground mt-2">
                      JPG, PNG, WEBP, or GIF (max 5MB)
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Photo Name */}
            {selectedFile && (
              <div>
                <Label htmlFor="photoName">Photo Name</Label>
                <Input
                  id="photoName"
                  value={photoName}
                  onChange={(e) => setPhotoName(e.target.value)}
                  placeholder="Enter photo name"
                  className="mt-2"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Defaults to the filename without extension
                </p>
              </div>
            )}

            {/* Caption */}
            <div>
              <Label htmlFor="caption">Caption (Optional)</Label>
              <Textarea
                id="caption"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Add a description or notes about this photo..."
                rows={3}
                className="mt-2"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Role</Label>
              <Select
                value={photoRole}
                onValueChange={(value) =>
                  setPhotoRole(value as 'progress' | 'before' | 'after')
                }
              >
                <SelectTrigger className="h-9 text-xs bg-muted/40 border border-muted-foreground/30">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="text-xs">
                  <SelectItem value="progress">Progress</SelectItem>
                  <SelectItem value="before">Before</SelectItem>
                  <SelectItem value="after">After</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Privacy Level */}
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Privacy</Label>
              <Select
                value={privacyLevel}
                onValueChange={(value) => setPrivacyLevel(value as 'personal' | 'public')}
              >
                <SelectTrigger className="h-9 text-xs bg-muted/40 border border-muted-foreground/30">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="text-xs">
                  <SelectItem value="personal">Private</SelectItem>
                  <SelectItem value="public">Public</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {privacyLevel === 'personal' && (
              <div className="flex items-start gap-2 p-3 bg-warning-soft/10 border border-warning-soft/40 rounded-lg">
                <AlertTriangle className="w-4 h-4 text-warning-soft mt-0.5" />
                <div className="text-xs text-warning-soft">
                  Private photos use encrypted storage and cannot be accessed by Project Partner staff,
                  even for troubleshooting purposes.
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex justify-end gap-2 pt-4">
              <Button
                variant="outline"
                onClick={handleCancel}
                disabled={uploading}
              >
                Cancel
              </Button>
              <Button
                onClick={handleUpload}
                disabled={!selectedFile || uploading}
              >
                {uploading ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Uploading...
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4 mr-2" />
                    Upload Photo
                  </>
                )}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

