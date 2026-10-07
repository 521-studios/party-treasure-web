output "s3_bucket_name" {
  description = "party-treasure-web S3 bucket name"
  value       = aws_s3_bucket.site.id
}

output "s3_bucket_arn" {
  description = "party-treasure-web S3 bucket ARN"
  value       = aws_s3_bucket.site.arn
}

output "s3_bucket_regional_domain" {
  description = "party-treasure-web S3 bucket regional domain (CloudFront origin)"
  value       = aws_s3_bucket.site.bucket_regional_domain_name
}

output "active_sha" {
  description = "Git SHA of the currently deployed site build"
  value       = var.active_sha
}
